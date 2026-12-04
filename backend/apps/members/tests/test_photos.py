"""HTTP tests for the member photo endpoint (issue #5, T10).

Specs: S6, S21, S24, S30. Every upload/download goes through
/api/members/<pk>/photo/. Pillow is used only to build fixtures and to read
the stored bytes back: the assertions inspect the file that the endpoint
actually wrote, never just a status code.

MEDIA_ROOT is overridden with a fresh system-temp directory for every test,
so no test can write into LOCALGYM_DATA_DIR or the repository.
"""

import io
import os
import struct
import tempfile
import time
import uuid
import zlib
from datetime import date
from pathlib import Path

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import override_settings
from PIL import ExifTags, Image

from apps.members.models import Member
from apps.members.tests._shared import MEMBERS_URL, NOT_FOUND_BODY, MemberApiTestCase, staff_user

PHOTO_URL = MEMBERS_URL + '{}/photo/'
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
HEIC_MESSAGE = 'no se admite HEIC'
SIZE_MESSAGE = 'La foto no puede superar 5 MB.'
UNSUPPORTED_MESSAGE = (
    'Formato de imagen no soportado: no se admite HEIC; usá JPEG, PNG o WebP.'
)
TOO_LARGE_OUTPUT_MESSAGE = 'La foto procesada no puede superar 5 MB.'
BOMB_MESSAGE = 'La foto tiene dimensiones demasiado grandes para procesarla.'
BUSY_MESSAGE = 'El servidor está ocupado procesando fotos. Probá de nuevo en unos segundos.'


def bomb_header_bytes(width=15000, height=15000):
    """A header-only PNG: tiny on the wire, above Pillow's own pixel limit."""

    def chunk(tag, data):
        return (
            struct.pack('>I', len(data))
            + tag
            + data
            + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IEND', b'')


def image_bytes(image_format='PNG', size=(1200, 600), orientation=None, gps=False):
    """Build a real image in memory; EXIF is written by Pillow itself."""
    image = Image.new('RGB', size, (180, 30, 90))
    options = {}
    if orientation is not None or gps:
        exif = Image.Exif()
        if orientation is not None:
            exif[ExifTags.Base.Orientation] = orientation
        if gps:
            exif.get_ifd(ExifTags.IFD.GPSInfo)[1] = 'N'
        options['exif'] = exif
    output = io.BytesIO()
    image.save(output, format=image_format, **options)
    return output.getvalue()


def opened_during_process(raw):
    """Capture the Pillow objects process_photo opens, to inspect draft size."""
    from unittest.mock import patch

    from apps.members import photos

    opened = []
    real_open = Image.open

    def capture_open(fp, *args, **kwargs):
        image = real_open(fp, *args, **kwargs)
        opened.append(image)
        return image

    with patch.object(photos.Image, 'open', side_effect=capture_open):
        encoded = photos.process_photo(raw)
    return opened, encoded


def stored_image(member):
    """Open the file the endpoint stored and expose its bytes and facts."""
    member.refresh_from_db()
    path = Path(settings.MEDIA_ROOT) / member.photo.name
    assert path.is_file(), f'no stored photo at {path}'
    data = path.read_bytes()
    with Image.open(io.BytesIO(data)) as image:
        facts = {
            'format': image.format,
            'size': image.size,
            'exif': dict(image.getexif()),
        }
        if 34853 in image.getexif():
            facts['gps'] = dict(image.getexif().get_ifd(ExifTags.IFD.GPSInfo))
    return path, data, facts


class PhotoApiTestCase(MemberApiTestCase):
    """Per-test temp media root; cleanup runs after the settings override."""

    def setUp(self):
        super().setUp()
        self.media_temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_temp.cleanup)
        media_override = override_settings(MEDIA_ROOT=self.media_temp.name)
        media_override.enable()
        self.addCleanup(media_override.disable)

    def upload(self, data, *, name='client-photo.PNG', content_type='image/png',
               actor=None, member_id=None):
        self.login(self.admin if actor is None else actor)
        target = self.member.pk if member_id is None else member_id
        upload = SimpleUploadedFile(name, data, content_type=content_type)
        return self.client.post(PHOTO_URL.format(target), {'photo': upload})

    def download(self, actor=None, member_id=None):
        if actor is None:
            self.client.logout()
        else:
            self.login(actor)
        target = self.member.pk if member_id is None else member_id
        return self.client.get(PHOTO_URL.format(target))

    def media_files(self):
        return list(Path(self.media_temp.name).rglob('*'))


class PhotoUploadTests(PhotoApiTestCase):
    def test_s21_upload_stores_a_uuid_jpeg_under_the_media_root(self):
        response = self.upload(image_bytes(), name='foto de.mi perro.PNG')

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body['photo'], PHOTO_URL.format(self.member.pk))
        path, data, facts = stored_image(self.member)
        self.assertEqual(facts['format'], 'JPEG')
        name = Path(self.member.photo.name)
        self.assertEqual(name.parent.as_posix(), 'socios')
        self.assertEqual(name.suffix, '.jpg')
        uuid.UUID(name.stem)
        self.assertNotIn('foto', self.member.photo.name)
        self.assertNotIn('perro', self.member.photo.name)
        self.assertNotIn('PNG', self.member.photo.name)
        self.assertEqual(path.resolve().parent, (Path(settings.MEDIA_ROOT) / 'socios').resolve())
        self.assertNotIn(settings.BASE_DIR.resolve(), path.resolve().parents)
        self.assertTrue(data.startswith(b'\xff\xd8'))

    def test_s21_long_side_is_800_px_without_changing_the_aspect_ratio(self):
        response = self.upload(image_bytes(size=(1600, 400)))

        self.assertEqual(response.status_code, 200)
        _, _, facts = stored_image(self.member)
        self.assertEqual(facts['size'], (800, 200))

    def test_s8_stored_jpeg_uses_quality_80_quantization(self):
        response = self.upload(image_bytes(size=(1200, 600)), name='quality.png')

        self.assertEqual(response.status_code, 200)
        _, data, facts = stored_image(self.member)
        self.assertEqual(facts['format'], 'JPEG')
        with Image.open(io.BytesIO(data)) as stored:
            stored_tables = dict(stored.quantization)
            pixels = stored.copy()
        references = {}
        for quality in (75, 80, 85):
            output = io.BytesIO()
            pixels.save(output, format='JPEG', quality=quality)
            with Image.open(io.BytesIO(output.getvalue())) as reference:
                references[quality] = dict(reference.quantization)

        self.assertEqual(stored_tables, references[80])
        self.assertNotEqual(stored_tables, references[75])
        self.assertNotEqual(stored_tables, references[85])

    def test_s21_a_smaller_image_is_not_upscaled(self):
        response = self.upload(image_bytes(size=(300, 200)))

        self.assertEqual(response.status_code, 200)
        _, _, facts = stored_image(self.member)
        self.assertEqual(facts['size'], (300, 200))

    def test_s21_orientation_is_applied_before_exif_is_stripped(self):
        # Orientation 6 rotates the 1200x600 source to 600x1200; scaling its
        # long side to 800 must produce 400x800, not 800x400.
        source = image_bytes('JPEG', size=(1200, 600), orientation=6, gps=True)
        with Image.open(io.BytesIO(source)) as check:
            self.assertEqual(check.getexif()[ExifTags.Base.Orientation], 6)
            self.assertIn(1, check.getexif().get_ifd(ExifTags.IFD.GPSInfo))

        response = self.upload(source, name='EXIF.jpg', content_type='image/jpeg')

        self.assertEqual(response.status_code, 200)
        _, _, facts = stored_image(self.member)
        self.assertEqual(facts['size'], (400, 800))
        self.assertEqual(facts['exif'], {})
        self.assertNotIn('gps', facts)

    def test_s21_png_is_accepted_and_reencoded_as_jpeg(self):
        response = self.upload(
            image_bytes('PNG', size=(100, 100)), name='real.png', content_type='image/png'
        )

        self.assertEqual(response.status_code, 200)
        _, _, facts = stored_image(self.member)
        self.assertEqual(facts['format'], 'JPEG')
        self.assertEqual(facts['size'], (100, 100))
        self.assertEqual(response.json()['photo'], PHOTO_URL.format(self.member.pk))

    def test_s21_webp_is_accepted_and_reencoded_as_jpeg(self):
        response = self.upload(
            image_bytes('WEBP', size=(90, 120)), name='real.webp', content_type='image/webp'
        )

        self.assertEqual(response.status_code, 200)
        _, _, facts = stored_image(self.member)
        self.assertEqual(facts['format'], 'JPEG')
        self.assertEqual(facts['size'], (90, 120))

    def test_s21_heic_is_rejected_with_a_clear_message(self):
        # Pillow cannot decode HEIC; the file surfaces as an unidentified
        # format, so the message names HEIC without asserting what the bytes
        # actually are.
        heic_like = b'\x00\x00\x00\x18ftypheic\x00\x00\x00\x00heicmif1' + b'\x00' * 64

        response = self.upload(heic_like, name='foto.heic', content_type='image/heic')

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'photo': [UNSUPPORTED_MESSAGE]})
        self.assertIn(HEIC_MESSAGE, response.json()['photo'][0])
        self.member.refresh_from_db()
        self.assertFalse(self.member.photo)
        self.assertEqual(self.media_files(), [])

    def test_s21_upload_above_five_megabytes_is_rejected(self):
        response = self.upload(b'\x00' * (MAX_UPLOAD_BYTES + 1))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'photo': [SIZE_MESSAGE]})
        self.member.refresh_from_db()
        self.assertFalse(self.member.photo)
        self.assertEqual(self.media_files(), [])

    def test_s5_upload_ceiling_is_the_photos_module_constant(self):
        from apps.members import photos, views

        self.assertIs(views.MAX_UPLOAD_BYTES, photos.MAX_UPLOAD_BYTES)

        response = self.upload(b'\x00' * (photos.MAX_UPLOAD_BYTES + 1))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'photo': [SIZE_MESSAGE]})
        self.member.refresh_from_db()
        self.assertFalse(self.member.photo)
        self.assertEqual(self.media_files(), [])

    def test_s1_large_landscape_jpeg_decodes_at_reduced_scale(self):
        source = image_bytes('JPEG', size=(4000, 3000))

        opened, encoded = opened_during_process(source)

        self.assertEqual(len(opened), 1)
        self.assertLessEqual(opened[0].width, 2000)
        self.assertLessEqual(opened[0].height, 1500)
        with Image.open(io.BytesIO(encoded)) as result:
            self.assertEqual(result.format, 'JPEG')
            self.assertEqual(result.size, (800, 600))
            self.assertEqual(result.getexif(), {})

    def test_s1_large_portrait_jpeg_decodes_at_reduced_scale(self):
        source = image_bytes('JPEG', size=(3000, 4000))

        opened, encoded = opened_during_process(source)

        self.assertEqual(len(opened), 1)
        self.assertLessEqual(opened[0].width, 1500)
        self.assertLessEqual(opened[0].height, 2000)
        with Image.open(io.BytesIO(encoded)) as result:
            self.assertEqual(result.size, (600, 800))

    def test_s1_draft_is_a_noop_below_the_long_side_cap(self):
        source = image_bytes('JPEG', size=(1200, 600))

        opened, encoded = opened_during_process(source)

        self.assertEqual(len(opened), 1)
        self.assertEqual((opened[0].width, opened[0].height), (1200, 600))
        with Image.open(io.BytesIO(encoded)) as result:
            self.assertEqual(result.size, (800, 400))

    def test_s1_exif_orientation_is_applied_after_draft(self):
        source = image_bytes('JPEG', size=(4000, 3000), orientation=6)

        opened, encoded = opened_during_process(source)

        self.assertEqual(len(opened), 1)
        self.assertLessEqual(opened[0].width, 2000)
        self.assertLessEqual(opened[0].height, 1500)
        with Image.open(io.BytesIO(encoded)) as result:
            self.assertEqual(result.size, (600, 800))
            self.assertEqual(result.getexif(), {})

    def test_s1_jpeg_keeps_the_higher_pixel_ceiling(self):
        from unittest.mock import patch

        from apps.members import photos

        with patch.object(photos, 'MAX_IMAGE_PIXELS', 100):
            encoded = photos.process_photo(image_bytes('JPEG', size=(200, 200)))

        with Image.open(io.BytesIO(encoded)) as result:
            self.assertEqual(result.size, (200, 200))

    def test_s1_jpeg_ceiling_rejects_oversized_sources(self):
        from unittest.mock import patch

        from apps.members import photos

        self.assertEqual(photos.JPEG_MAX_PIXELS, 50_000_000)
        self.assertEqual(photos.MAX_IMAGE_PIXELS, 20_000_000)

        with patch('apps.members.photos.JPEG_MAX_PIXELS', 100):
            response = self.upload(
                image_bytes('JPEG', size=(200, 200)),
                name='big.jpg',
                content_type='image/jpeg',
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'photo': [BOMB_MESSAGE]})
        self.assertEqual(self.media_files(), [])

    def test_s1_png_and_webp_keep_the_lower_pixel_ceiling(self):
        from unittest.mock import patch

        from apps.members import photos

        for image_format in ('PNG', 'WEBP'):
            with self.subTest(image_format=image_format):
                with patch.object(photos, 'MAX_IMAGE_PIXELS', 100):
                    with self.assertRaises(photos.PhotoError) as raised:
                        photos.process_photo(image_bytes(image_format, size=(200, 200)))
                self.assertEqual(str(raised.exception), BOMB_MESSAGE)

    def test_s30_processed_result_above_five_megabytes_is_rejected(self):
        # 800px JPEG quality 80 never realistically exceeds 5 MB, so the
        # guard is pinned by lowering only the output threshold.
        from unittest.mock import patch

        with patch('apps.members.photos.MAX_OUTPUT_BYTES', 64):
            response = self.upload(image_bytes(size=(100, 100)))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'photo': [TOO_LARGE_OUTPUT_MESSAGE]})
        self.member.refresh_from_db()
        self.assertFalse(self.member.photo)
        self.assertEqual(self.media_files(), [])

    def test_s21_malformed_and_non_image_uploads_are_field_errors(self):
        for payload, name in ((b'not an image at all', 'fake.png'), (b'', 'empty.jpg')):
            with self.subTest(name=name):
                response = self.upload(payload, name=name)

                self.assertEqual(response.status_code, 400)
                self.assertIn('photo', response.json())
                self.assertIsInstance(response.json()['photo'], list)
                self.member.refresh_from_db()
                self.assertFalse(self.member.photo)
        self.assertEqual(self.media_files(), [])

    def test_s21_decompression_bomb_is_rejected_as_a_field_error(self):
        from unittest.mock import patch

        with patch('apps.members.photos.MAX_IMAGE_PIXELS', 100):
            response = self.upload(image_bytes(size=(200, 200)))

        self.assertEqual(response.status_code, 400)
        self.assertIn('photo', response.json())
        self.assertEqual(self.media_files(), [])

    def test_s21_pillow_decompression_bomb_reports_dimensions_not_format(self):
        # Pillow rejects this 225 MP header inside Image.open, before the
        # code's own ceiling is reached; the reason must still be accurate.
        bomb = bomb_header_bytes()
        self.assertLess(len(bomb), 100)

        response = self.upload(bomb, name='bomb.png')

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'photo': [BOMB_MESSAGE]})
        self.member.refresh_from_db()
        self.assertFalse(self.member.photo)
        self.assertEqual(self.media_files(), [])

    def test_s21_configured_pillow_pixel_limit_reports_dimensions(self):
        # Pillow can also trip its guard at a configured threshold rather
        # than a bomb-sized header: the public reason must be the same.
        from unittest.mock import patch

        with patch.object(Image, 'MAX_IMAGE_PIXELS', 100):
            response = self.upload(image_bytes(size=(200, 200)))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'photo': [BOMB_MESSAGE]})
        self.member.refresh_from_db()
        self.assertFalse(self.member.photo)
        self.assertEqual(self.media_files(), [])

    def test_s21_missing_photo_field_is_a_field_error(self):
        self.login(self.admin)
        response = self.client.post(PHOTO_URL.format(self.member.pk), {})

        self.assertEqual(response.status_code, 400)
        self.assertIn('photo', response.json())
        self.assertEqual(self.media_files(), [])


class PhotoConcurrencyTests(PhotoApiTestCase):
    def test_s2_busy_processing_raises_the_dedicated_error(self):
        import threading
        from unittest.mock import patch

        from apps.members import photos

        self.assertEqual(photos.PROCESSING_WAIT_SECONDS, 10)
        with patch.object(photos, 'PROCESSING_SLOTS', threading.BoundedSemaphore(0)), patch.object(
            photos, 'PROCESSING_WAIT_SECONDS', 0.01
        ):
            with self.assertRaises(photos.PhotoBusyError) as raised:
                photos.process_photo(image_bytes(size=(120, 100)))

        self.assertEqual(str(raised.exception), BUSY_MESSAGE)

    def test_s2_cap_hit_is_a_503_field_error_with_no_file_or_row_change(self):
        import threading
        from unittest.mock import patch

        from apps.members import photos

        first = self.upload(image_bytes(size=(200, 100)), name='first.png')
        self.assertEqual(first.status_code, 200)
        stored_image(self.member)
        previous_name = self.member.photo.name
        before = self.snapshot()
        before_files = [path for path in self.media_files() if path.is_file()]

        with patch.object(photos, 'PROCESSING_SLOTS', threading.BoundedSemaphore(0)), patch.object(
            photos, 'PROCESSING_WAIT_SECONDS', 0.01
        ):
            response = self.upload(image_bytes(size=(120, 100)), name='second.png')

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {'photo': [BUSY_MESSAGE]})
        self.assertIn(BUSY_MESSAGE.encode('utf-8'), response.content)
        self.assertEqual(response.json()['photo'], [BUSY_MESSAGE])
        self.assertEqual(self.snapshot(), before)
        self.member.refresh_from_db()
        self.assertEqual(self.member.photo.name, previous_name)
        self.assertEqual([path for path in self.media_files() if path.is_file()], before_files)

    def test_s2_processing_slot_is_released_after_success_and_photo_error(self):
        from apps.members import photos

        def assert_two_slots_available():
            acquired = []
            try:
                for _ in range(2):
                    acquired.append(photos.PROCESSING_SLOTS.acquire(blocking=False))
                self.assertTrue(all(acquired))
                self.assertFalse(photos.PROCESSING_SLOTS.acquire(blocking=False))
            finally:
                for _ in acquired:
                    photos.PROCESSING_SLOTS.release()

        self.assertEqual(photos.PROCESSING_SLOTS._initial_value, 2)
        assert_two_slots_available()

        accepted = self.upload(image_bytes(size=(120, 100)))
        self.assertEqual(accepted.status_code, 200)
        assert_two_slots_available()

        rejected = self.upload(b'not an image at all', name='fake.png')
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(rejected.json(), {'photo': [UNSUPPORTED_MESSAGE]})
        assert_two_slots_available()

    def test_s2_an_unexpected_error_still_releases_the_processing_slot(self):
        from unittest.mock import patch

        from apps.members import photos

        initial = photos.PROCESSING_SLOTS._value
        self.assertEqual(initial, 2)

        with patch.object(photos.ImageOps, 'exif_transpose', side_effect=RuntimeError('boom')):
            with self.assertRaises(photos.PhotoError):
                photos.process_photo(image_bytes(size=(120, 100)))

        self.assertEqual(photos.PROCESSING_SLOTS._value, initial)

    def test_s2_real_semaphore_caps_overlapping_processing_at_two(self):
        import threading
        from unittest.mock import patch

        from apps.members import photos

        raw = image_bytes('PNG', size=(64, 64))
        real_exif_transpose = photos.ImageOps.exif_transpose
        guard = threading.Lock()
        active = {'now': 0, 'max': 0}
        pair_inside = threading.Barrier(2, timeout=5)
        release = threading.Event()
        two_observed = threading.Event()

        def instrumented(image):
            with guard:
                active['now'] += 1
                active['max'] = max(active['max'], active['now'])
                if active['now'] >= 2:
                    two_observed.set()
            try:
                pair_inside.wait(timeout=5)
                release.wait(timeout=5)
            finally:
                with guard:
                    active['now'] -= 1
            return real_exif_transpose(image)

        results = []

        def worker():
            try:
                results.append(photos.process_photo(raw))
            except Exception as exc:  # asserted on the main thread, not in a worker
                results.append(exc)

        with patch.object(photos.ImageOps, 'exif_transpose', side_effect=instrumented):
            threads = [threading.Thread(target=worker) for _ in range(4)]
            for thread in threads:
                thread.start()
            try:
                self.assertTrue(two_observed.wait(timeout=5))
            finally:
                release.set()
            for thread in threads:
                thread.join(timeout=10)

        self.assertEqual([thread for thread in threads if thread.is_alive()], [])
        self.assertEqual(len(results), 4)
        self.assertTrue(all(isinstance(result, bytes) for result in results), results)
        self.assertEqual(active['max'], 2)


class PhotoReplacementTests(PhotoApiTestCase):
    def test_s3_replacement_leaves_the_previous_file_for_the_sweep(self):
        first = self.upload(image_bytes(size=(400, 200)), name='first.png')
        self.assertEqual(first.status_code, 200)
        _, old_bytes, _ = stored_image(self.member)
        old_name = self.member.photo.name
        old_path = Path(settings.MEDIA_ROOT) / old_name
        # Outside the grace window: the sweep may collect it after the upload.
        old_mtime = time.time() - 3600
        os.utime(old_path, (old_mtime, old_mtime))

        second = self.upload(image_bytes(size=(600, 300)), name='second.png')
        self.assertEqual(second.status_code, 200)
        _, new_bytes, _ = stored_image(self.member)
        new_path = Path(settings.MEDIA_ROOT) / self.member.photo.name

        self.assertNotEqual(old_name, self.member.photo.name)
        self.assertNotEqual(old_bytes, new_bytes)
        self.assertTrue(old_path.is_file())
        self.assertTrue(new_path.is_file())
        self.assertCountEqual(
            [path for path in self.media_files() if path.is_file()], [old_path, new_path]
        )

        output = io.StringIO()
        call_command('members_sweep_photos', stdout=output)

        self.assertFalse(old_path.exists())
        self.assertTrue(new_path.exists())
        self.assertIn(f'Eliminado: {old_name}', output.getvalue())
        self.assertEqual([path for path in self.media_files() if path.is_file()], [new_path])

    def test_s21_failed_replacement_keeps_the_previous_photo(self):
        first = self.upload(image_bytes(size=(400, 200)), name='first.png')
        self.assertEqual(first.status_code, 200)
        _, before, _ = stored_image(self.member)
        previous_name = self.member.photo.name

        rejected = self.upload(b'\x00' * (MAX_UPLOAD_BYTES + 1), name='huge.png')

        self.assertEqual(rejected.status_code, 400)
        _, after, _ = stored_image(self.member)
        self.assertEqual(after, before)
        self.assertEqual(self.member.photo.name, previous_name)
        self.assertEqual([path for path in self.media_files() if path.is_file()], [
            Path(settings.MEDIA_ROOT) / previous_name
        ])

    def test_s3_replacement_does_not_delete_the_previous_file(self):
        from unittest.mock import patch

        first = self.upload(image_bytes(size=(400, 200)), name='first.png')
        self.assertEqual(first.status_code, 200)
        _, before, _ = stored_image(self.member)
        previous_name = self.member.photo.name

        self.client.raise_request_exception = False
        with patch(
            'apps.members.photos.default_storage.delete',
            side_effect=OSError('read-only media'),
        ) as delete:
            response = self.upload(image_bytes(size=(600, 300)), name='second.png')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['photo'], PHOTO_URL.format(self.member.pk))
        delete.assert_not_called()
        _, after, _ = stored_image(self.member)
        self.assertNotEqual(after, before)
        self.assertCountEqual(
            [path for path in self.media_files() if path.is_file()],
            [
                Path(settings.MEDIA_ROOT) / previous_name,
                Path(settings.MEDIA_ROOT) / self.member.photo.name,
            ],
        )

    def test_s3_replace_member_photo_does_not_delete_the_previous_file(self):
        from unittest.mock import patch

        from apps.members.photos import process_photo, replace_member_photo

        first = self.upload(image_bytes(size=(100, 100)), name='first.png')
        self.assertEqual(first.status_code, 200)
        self.member.refresh_from_db()
        previous_name = self.member.photo.name
        encoded = process_photo(image_bytes(size=(200, 100)))

        with patch(
            'apps.members.photos.default_storage.delete',
            side_effect=PermissionError('denied'),
        ) as delete:
            stored_name = replace_member_photo(self.member, encoded, self.reception)

        delete.assert_not_called()
        self.assertEqual(stored_name, self.member.photo.name)
        self.member.refresh_from_db()
        self.assertEqual(self.member.photo.name, stored_name)
        self.assertEqual(self.member.updated_by, self.reception)
        self.assertTrue((Path(settings.MEDIA_ROOT) / previous_name).is_file())
        _, data, _ = stored_image(self.member)
        with Image.open(io.BytesIO(data)) as image:
            self.assertEqual(image.size, (200, 100))

    def test_s21_a_failed_database_write_leaves_no_orphan_file(self):
        from unittest.mock import patch

        with patch.object(Member, 'save', side_effect=OSError('database down')):
            with self.assertRaises(OSError):
                self.upload(image_bytes(size=(100, 100)))

        self.assertEqual([path for path in self.media_files() if path.is_file()], [])
        self.member.refresh_from_db()
        self.assertFalse(self.member.photo)


class PhotoDownloadReplacementTests(PhotoApiTestCase):
    def test_s4_in_flight_download_survives_replacement_and_the_sweep_collects_old_file(self):
        first = self.upload(image_bytes(size=(400, 200)), name='first.png')
        self.assertEqual(first.status_code, 200)
        _, original_bytes, _ = stored_image(self.member)
        old_name = self.member.photo.name
        old_path = Path(settings.MEDIA_ROOT) / old_name

        # The response has not been consumed yet: the replacement happens
        # while its body is still in flight (S4).
        download = self.download(self.admin)
        self.assertEqual(download.status_code, 200)
        replacement = self.upload(image_bytes(size=(600, 300)), name='second.png')
        self.assertEqual(replacement.status_code, 200)

        body = b''.join(download.streaming_content)
        download.close()
        self.assertEqual(body, original_bytes)
        self.assertTrue(old_path.is_file())

        _, new_bytes, _ = stored_image(self.member)
        self.assertNotEqual(new_bytes, original_bytes)
        new_path = Path(settings.MEDIA_ROOT) / self.member.photo.name
        self.assertNotEqual(old_path, new_path)
        self.assertTrue(new_path.is_file())

        # The sweep, and only the sweep, collects the unreferenced old file.
        old_mtime = time.time() - 3600
        os.utime(old_path, (old_mtime, old_mtime))
        output = io.StringIO()
        call_command('members_sweep_photos', stdout=output)

        self.assertFalse(old_path.exists())
        self.assertTrue(new_path.is_file())
        self.assertIn(f'Eliminado: {old_name}', output.getvalue())
        self.assertEqual([path for path in self.media_files() if path.is_file()], [new_path])


class PhotoAccessTests(PhotoApiTestCase):
    def setUp(self):
        super().setUp()
        response = self.upload(image_bytes(size=(200, 100)))
        self.assertEqual(response.status_code, 200)
        _, self.photo_bytes, _ = stored_image(self.member)

    def download_bytes(self, actor):
        response = self.download(actor)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'image/jpeg')
        return b''.join(response.streaming_content)

    def test_s21_s24_admin_recepcion_and_professor_can_download_bytes(self):
        for actor in (self.admin, self.reception, self.professor):
            with self.subTest(role=actor.role):
                self.assertEqual(self.download_bytes(actor), self.photo_bytes)

    def test_s24_professor_upload_is_the_uniform_404_but_download_is_allowed(self):
        missing = self.download(self.professor, member_id=999999)
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(missing.json(), NOT_FOUND_BODY)

        before = self.member.photo.name
        response = self.upload(
            image_bytes(size=(120, 120)), actor=self.professor, name='forbidden.png'
        )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), missing.json())
        self.assertEqual(self.download_bytes(self.professor), self.photo_bytes)
        self.member.refresh_from_db()
        self.assertEqual(self.member.photo.name, before)
        self.assertEqual(
            [path for path in self.media_files() if path.is_file()],
            [Path(settings.MEDIA_ROOT) / before],
        )

    def test_s21_s24_anonymous_download_is_the_uniform_404(self):
        missing = self.download(member_id=999999)
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(missing.json(), NOT_FOUND_BODY)

        response = self.download()
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), missing.json())

    def test_s24_role_denied_download_is_the_uniform_404(self):
        guest = staff_user('guest', 'guest')
        missing = self.download(guest, member_id=999999)

        response = self.download(guest)
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), missing.json())

    def test_s21_member_without_a_photo_downloads_as_404(self):
        other = Member.objects.create(
            first_name='Sin', last_name='Foto', document_type='CC',
            document_number='99888', phone='3009999999', email='',
            birth_date=date(1990, 5, 4),
            emergency_contact_first_name='Luis', emergency_contact_last_name='Perez',
            emergency_contact_phone='3009876543', emergency_contact_relationship='Hermano',
        )
        response = self.download(self.admin, member_id=other.pk)

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), NOT_FOUND_BODY)

    def test_s21_missing_member_upload_and_download_are_uniform_404(self):
        missing = self.download(self.admin, member_id=999999)
        self.assertEqual(missing.status_code, 404)

        upload = self.upload(image_bytes(), member_id=999999)
        self.assertEqual(upload.status_code, 404)
        self.assertEqual(upload.json(), missing.json())
        self.assertEqual(
            [path for path in self.media_files() if path.is_file()],
            [Path(settings.MEDIA_ROOT) / self.member.photo.name],
        )


class PhotoOptionalCreateTests(PhotoApiTestCase):
    def test_s21_create_without_a_photo_still_works(self):
        self.login(self.admin)
        response = self.client.post(
            MEMBERS_URL,
            {
                'first_name': 'Nuevo', 'last_name': 'Socio', 'document_type': 'CC',
                'document_number': '99888', 'phone': '3005551234', 'email': '',
                'birth_date': '1990-05-04',
                'emergency_contact_first_name': 'Luis',
                'emergency_contact_last_name': 'Perez',
                'emergency_contact_phone': '3009876543',
                'emergency_contact_relationship': 'Hermano',
            },
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertIsNone(response.json()['photo'])
        created = Member.objects.get(pk=response.json()['id'])
        self.assertFalse(created.photo)
        self.assertEqual(self.media_files(), [])
