"""Tests for the startup photo sweep (issue #63, T4/S3).

The sweep is the only owner of file deletion. All files here live under a
fresh system-temp MEDIA_ROOT: no test writes into LOCALGYM_DATA_DIR or the
repository.
"""

import io
import os
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.core.management import call_command
from django.test import override_settings

from apps.members.models import Member
from apps.members.tests._shared import MemberApiTestCase

PHOTO_DIRECTORY = 'socios'
OLD_AGE_SECONDS = 3600
RECENT_AGE_SECONDS = 60


class SweepPhotosTests(MemberApiTestCase):
    def setUp(self):
        super().setUp()
        self.media_temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_temp.cleanup)
        media_override = override_settings(MEDIA_ROOT=self.media_temp.name)
        media_override.enable()
        self.addCleanup(media_override.disable)
        self.photo_dir = Path(self.media_temp.name) / PHOTO_DIRECTORY
        self.photo_dir.mkdir()

    def write_file(self, path, *, age=OLD_AGE_SECONDS):
        path.write_bytes(b'stored jpeg')
        when = time.time() - age
        os.utime(path, (when, when))
        return path

    def write_photo(self, name, *, age=OLD_AGE_SECONDS):
        return self.write_file(self.photo_dir / name, age=age)

    def reference(self, name):
        Member.objects.filter(pk=self.member.pk).update(photo=f'{PHOTO_DIRECTORY}/{name}')

    def sweep(self, *args, **options):
        output = io.StringIO()
        call_command('members_sweep_photos', *args, stdout=output, **options)
        return output.getvalue()

    def test_s3_sweep_deletes_an_orphan_and_keeps_a_referenced_photo(self):
        orphan = self.write_photo('orphan.jpg')
        referenced = self.write_photo('referenced.jpg')
        self.reference('referenced.jpg')

        output = self.sweep()

        self.assertFalse(orphan.exists())
        self.assertTrue(referenced.exists())
        self.assertIn('Eliminado: socios/orphan.jpg', output)
        self.assertIn('Archivos revisados: 2, eliminados: 1, conservados: 1.', output)

    def test_s3_an_undeletable_orphan_is_kept_and_the_sweep_continues(self):
        locked = self.write_photo('a_locked.jpg')
        free = self.write_photo('z_free.jpg')
        real_unlink = Path.unlink

        def unlink(path, *args, **kwargs):
            if path.name == 'a_locked.jpg':
                raise PermissionError(13, 'Permission denied', str(path))
            return real_unlink(path, *args, **kwargs)

        with patch.object(Path, 'unlink', unlink):
            output = self.sweep()

        self.assertTrue(locked.exists())
        self.assertFalse(free.exists())
        self.assertIn('No se pudo eliminar: socios/a_locked.jpg (archivo en uso).', output)
        self.assertIn('Archivos revisados: 2, eliminados: 1, conservados: 1.', output)

    def test_s3_dry_run_reports_the_orphan_without_deleting_it(self):
        orphan = self.write_photo('orphan.jpg')
        referenced = self.write_photo('referenced.jpg')
        self.reference('referenced.jpg')

        output = self.sweep(dry_run=True)

        self.assertTrue(orphan.exists())
        self.assertTrue(referenced.exists())
        self.assertIn('Se eliminaria: socios/orphan.jpg', output)
        self.assertNotIn('Eliminado:', output)
        self.assertIn('Archivos revisados: 2, eliminados: 0, conservados: 2.', output)

    def test_s3_a_recent_file_is_kept_unless_all_is_requested(self):
        recent = self.write_photo('recent.jpg', age=RECENT_AGE_SECONDS)
        old = self.write_photo('old.jpg')

        self.sweep()
        self.assertTrue(recent.exists())
        self.assertFalse(old.exists())

        output = self.sweep(all=True)
        self.assertFalse(recent.exists())
        self.assertIn('Eliminado: socios/recent.jpg', output)

    def test_s3_a_missing_media_directory_is_not_an_error(self):
        missing = Path(self.media_temp.name) / 'sin-media'
        with override_settings(MEDIA_ROOT=missing):
            output = self.sweep()

        self.assertFalse(missing.exists())
        self.assertIn('Carpeta de fotos no encontrada', output)
        self.assertIn('Archivos revisados: 0, eliminados: 0, conservados: 0.', output)

    def test_s3_an_empty_photo_name_never_matches_a_file(self):
        first = self.write_photo('first.jpg')
        second = self.write_photo('second.jpg')
        Member.objects.filter(pk=self.member.pk).update(photo='')

        output = self.sweep()

        self.assertFalse(first.exists())
        self.assertFalse(second.exists())
        self.assertIn('Archivos revisados: 2, eliminados: 2, conservados: 0.', output)

    def test_s3_the_sweep_never_deletes_outside_the_photo_directory(self):
        orphan = self.write_photo('orphan.jpg')
        outside = self.write_file(Path(self.media_temp.name) / 'outside.jpg')
        nested_dir = self.photo_dir / 'sub'
        nested_dir.mkdir()
        nested = self.write_file(nested_dir / 'nested.jpg')

        self.sweep(all=True)

        self.assertFalse(orphan.exists())
        self.assertTrue(outside.exists())
        self.assertTrue(nested.exists())
        self.assertEqual(Path(settings.MEDIA_ROOT), Path(self.media_temp.name))
