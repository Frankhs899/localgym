"""Upload-side photo processing and replacement for members (S21, S30).

The client's filename and declared content type are never used: Pillow detects
the real format, applies EXIF orientation, strips metadata, rescales to an
800px long side and re-encodes as quality-80 JPEG. Only the resulting bytes
reach storage; the previous file is left unreferenced for the startup sweep (S3).
"""

import logging
import time
import warnings
from io import BytesIO
from threading import BoundedSemaphore

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import transaction
from PIL import Image, ImageOps

from apps.members.models import member_photo_path

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_OUTPUT_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
JPEG_MAX_PIXELS = 50_000_000
LONG_SIDE = 800
JPEG_DRAFT_LONG_SIDE = 1600
JPEG_QUALITY = 80
ALLOWED_FORMATS = frozenset({'JPEG', 'PNG', 'WEBP'})
METADATA_INFO_KEYS = ('exif', 'Raw profile type exif', 'xmp', 'XML:com.adobe.xmp')
# A single waitress process serves uploads: cap the memory-heavy decode/resize
# work instead of letting simultaneous requests exhaust RAM (S2).
PROCESSING_SLOTS = BoundedSemaphore(2)
PROCESSING_WAIT_SECONDS = 10
logger = logging.getLogger(__name__)
SLOW_PROCESSING_SECONDS = 2.0

UPLOAD_TOO_LARGE_MESSAGE = 'La foto no puede superar 5 MB.'
OUTPUT_TOO_LARGE_MESSAGE = 'La foto procesada no puede superar 5 MB.'
# Pillow cannot decode HEIC. An undecodable upload may be HEIC, a malformed
# file or something else entirely: the message names HEIC as unsupported
# without claiming to have identified what the bytes are (S21).
UNSUPPORTED_FORMAT_MESSAGE = (
    'Formato de imagen no soportado: no se admite HEIC; usá JPEG, PNG o WebP.'
)
DECOMPRESSION_BOMB_MESSAGE = 'La foto tiene dimensiones demasiado grandes para procesarla.'
PHOTO_REQUIRED_MESSAGE = 'Este campo es requerido.'
PHOTO_BUSY_MESSAGE = 'El servidor está ocupado procesando fotos. Probá de nuevo en unos segundos.'


class PhotoError(Exception):
    """A rejected photo: the view turns it into a keyed serializer error."""


class PhotoBusyError(Exception):
    """No processing slot became available before the wait expired (S2)."""


def jpeg_draft_target(size):
    """Keep the source aspect: Pillow's draft() takes a minimum per axis."""
    width, height = size
    if width >= height:
        return (JPEG_DRAFT_LONG_SIDE, max(1, height * JPEG_DRAFT_LONG_SIDE // width))
    return (max(1, width * JPEG_DRAFT_LONG_SIDE // height), JPEG_DRAFT_LONG_SIDE)


def process_photo(raw, member_id=None):
    """Return processed JPEG bytes, or raise a public PhotoError/BusyError."""
    started = time.monotonic()
    if len(raw) > MAX_UPLOAD_BYTES:
        raise PhotoError(UPLOAD_TOO_LARGE_MESSAGE)

    if not PROCESSING_SLOTS.acquire(timeout=PROCESSING_WAIT_SECONDS):
        raise PhotoBusyError(PHOTO_BUSY_MESSAGE)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw)) as source:
                # The header carries the real source dimensions: draft()
                # changes size in place and must not redefine this fact (S6).
                source_dimensions = source.size
                detected_format = (source.format or '').upper()
                if detected_format not in ALLOWED_FORMATS:
                    raise PhotoError(UNSUPPORTED_FORMAT_MESSAGE)
                pixel_ceiling = JPEG_MAX_PIXELS if detected_format == 'JPEG' else MAX_IMAGE_PIXELS
                if source.width * source.height > pixel_ceiling:
                    raise PhotoError(DECOMPRESSION_BOMB_MESSAGE)
                if detected_format == 'JPEG':
                    # S1.1: draft() is in-place and only valid before the image
                    # loads; libjpeg then decodes at 1/2, 1/4 or 1/8 scale.
                    source.draft('RGB', jpeg_draft_target(source.size))
                # Pillow's copy keeps the EXIF block, so the metadata is
                # dropped below, after the rotation has been applied.
                oriented = ImageOps.exif_transpose(source) or source.copy()

        with oriented:
            for key in METADATA_INFO_KEYS:
                oriented.info.pop(key, None)
            # thumbnail() never enlarges an image smaller than the target.
            oriented.thumbnail((LONG_SIDE, LONG_SIDE), Image.Resampling.LANCZOS)
            output_dimensions = oriented.size
            with oriented.convert('RGB') as encoded_image:
                output = BytesIO()
                encoded_image.save(output, format='JPEG', quality=JPEG_QUALITY)
            encoded = output.getvalue()

        if len(encoded) > MAX_OUTPUT_BYTES:
            raise PhotoError(OUTPUT_TOO_LARGE_MESSAGE)
        duration_ms = (time.monotonic() - started) * 1000
        level = (
            logging.WARNING
            if duration_ms / 1000 > SLOW_PROCESSING_SECONDS
            else logging.INFO
        )
        logger.log(
            level,
            'photo processed member_id=%s input_bytes=%s '
            'source_dimensions=%sx%s output_dimensions=%sx%s duration_ms=%.1f',
            member_id,
            len(raw),
            *source_dimensions,
            *output_dimensions,
            duration_ms,
        )
        return encoded
    except PhotoError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        # Pillow raises these while opening or decoding oversized images,
        # before the code's own ceiling can report the real reason (S21).
        raise PhotoError(DECOMPRESSION_BOMB_MESSAGE) from exc
    except Exception as exc:
        # Pillow plugins signal malformed input with many different exception
        # types; none of them may escape as a 500 (S21).
        raise PhotoError(UNSUPPORTED_FORMAT_MESSAGE) from exc
    finally:
        PROCESSING_SLOTS.release()


def replace_member_photo(member, encoded, actor):
    """Store the new JPEG first and commit the row; the sweep owns old files (S3)."""
    stored_name = default_storage.save(
        member_photo_path(member, 'processed.jpg'), ContentFile(encoded)
    )
    try:
        with transaction.atomic():
            member.photo = stored_name
            member.updated_by = actor
            member.save(update_fields=['photo', 'updated_by', 'updated_at'])
    except Exception:
        # A failed database write must not leave an unreferenced file behind.
        # This deletes the file stored by this request, not the previous one.
        default_storage.delete(stored_name)
        raise
    # The previous file stays on disk unreferenced: only the sweep deletes it.
    return stored_name
