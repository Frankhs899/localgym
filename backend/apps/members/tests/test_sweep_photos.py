"""Tests for the startup photo sweep (issue #63, T4/S3).

The sweep is the only owner of file deletion. All files here live under a
fresh system-temp MEDIA_ROOT: no test writes into LOCALGYM_DATA_DIR or the
repository.
"""

import io
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.core.management import call_command
from django.test import override_settings

from apps.members.models import Member
from apps.members.photos import replace_member_photo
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

    def test_s1_a_separate_process_sweep_keeps_an_upload_in_flight_file(self):
        from apps.members import photos

        backend_dir = Path(__file__).resolve().parents[3]
        # An independent Python process: the sweep the launcher or an operator
        # runs next to the live server, with the row still uncommitted.
        child_code = '''
import sys
import django

django.setup()
from django.conf import settings

settings.MEDIA_ROOT = sys.argv[1]
from django.core.management import call_command
from apps.members.management.commands import members_sweep_photos as sweep


class EmptyQuerySet:
    def exists(self):
        return False

    def count(self):
        return 0


class UncommittedRows:
    def values_list(self, *args, **kwargs):
        return []

    def filter(self, *args, **kwargs):
        return EmptyQuerySet()

    def exclude(self, *args, **kwargs):
        return EmptyQuerySet()


sweep.Member.objects = UncommittedRows()
call_command('members_sweep_photos', all=True)
'''
        child_output = []

        def sweep_from_another_process():
            env = os.environ.copy()
            env['DJANGO_SETTINGS_MODULE'] = 'config.settings'
            env['PYTHONPATH'] = str(backend_dir)
            result = subprocess.run(
                [sys.executable, '-c', child_code, self.media_temp.name],
                cwd=backend_dir,
                env=env,
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            child_output.append(result.stdout)

        real_save = photos.default_storage.save

        def save_then_sweep(name, content):
            stored_name = real_save(name, content)
            sweep_from_another_process()
            return stored_name

        with patch.object(photos.default_storage, 'save', save_then_sweep):
            replace_member_photo(self.member, b'in-flight jpeg', self.reception)

        stored_path = Path(settings.MEDIA_ROOT) / self.member.photo.name
        self.assertTrue(stored_path.is_file())
        self.assertEqual(stored_path.read_bytes(), b'in-flight jpeg')
        self.assertNotIn('Eliminado:', child_output[0])
        self.assertIn('Archivos revisados: 1, eliminados: 0, conservados: 1.', child_output[0])

    def test_s1_a_mark_from_a_dead_uploader_is_reclaimed_by_the_sweep(self):
        from apps.members import photos

        stale = self.write_photo('stale.jpg')
        marker = (
            Path(self.media_temp.name)
            / '.photo-uploads'
            / f'{PHOTO_DIRECTORY}/stale.jpg.uploading'
        )
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text('2000000000', encoding='ascii')

        with patch.object(photos, 'pid_is_alive', return_value=False):
            output = self.sweep(all=True)

        self.assertFalse(stale.exists())
        self.assertFalse(marker.exists())
        self.assertIn('Eliminado: socios/stale.jpg', output)
        self.assertIn('Archivos revisados: 1, eliminados: 1, conservados: 0.', output)

    def test_s1_an_old_mark_is_reclaimed_even_with_a_live_pid(self):
        aged = self.write_photo('aged.jpg')
        marker = (
            Path(self.media_temp.name)
            / '.photo-uploads'
            / f'{PHOTO_DIRECTORY}/aged.jpg.uploading'
        )
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text(str(os.getpid()), encoding='ascii')
        when = time.time() - 16 * 60
        os.utime(marker, (when, when))

        output = self.sweep(all=True)

        self.assertFalse(aged.exists())
        self.assertFalse(marker.exists())
        self.assertIn('Eliminado: socios/aged.jpg', output)

    def test_s1_each_file_is_decided_against_the_current_reference_state(self):
        first = self.write_photo('a_first.jpg')
        late = self.write_photo('z_late.jpg')
        real_stat = Path.stat

        def stat_and_commit_late_reference(path, *args, **kwargs):
            if path.name == 'a_first.jpg':
                self.reference('z_late.jpg')
            return real_stat(path, *args, **kwargs)

        with patch.object(Path, 'stat', stat_and_commit_late_reference):
            output = self.sweep()

        self.assertFalse(first.exists())
        self.assertTrue(late.exists())
        self.assertIn('Eliminado: socios/a_first.jpg', output)
        self.assertNotIn('Eliminado: socios/z_late.jpg', output)
        self.assertIn('Archivos revisados: 2, eliminados: 1, conservados: 1.', output)

    def test_s4_the_sweep_announces_the_directory_and_reference_count_first(self):
        self.write_photo('referenced.jpg')
        self.reference('referenced.jpg')
        self.write_photo('orphan.jpg')

        output = self.sweep()

        lines = output.splitlines()
        self.assertEqual(
            lines[0],
            f'Revisando fotos en {self.photo_dir}, referenciadas: 1.',
        )
        self.assertIn('Eliminado: socios/orphan.jpg', lines)
        self.assertEqual(lines[-1], 'Archivos revisados: 2, eliminados: 1, conservados: 1.')

        missing = Path(self.media_temp.name) / 'sin-media'
        with override_settings(MEDIA_ROOT=missing):
            missing_output = self.sweep()
        self.assertEqual(missing_output.splitlines(), [
            f'Carpeta de fotos no encontrada: {missing / PHOTO_DIRECTORY}.',
            'Archivos revisados: 0, eliminados: 0, conservados: 0.',
        ])

    @unittest.skipUnless(os.name == 'nt', 'solo Windows: OpenProcess')
    def test_s1_an_unopenable_windows_handle_is_treated_as_alive(self):
        from apps.members import photos

        with patch('ctypes.WinDLL') as win_dll:
            kernel32 = win_dll.return_value
            kernel32.OpenProcess.return_value = 0
            self.assertTrue(photos.pid_is_alive(os.getpid()))
            kernel32.GetExitCodeProcess.assert_not_called()

    def test_s2_a_file_vanishing_before_stat_does_not_abort_the_sweep(self):
        vanished = self.write_photo('vanished.jpg')
        orphan = self.write_photo('z_orphan.jpg')
        real_stat = Path.stat
        real_is_file = Path.is_file

        def stat_after_disappearing(path, *args, **kwargs):
            if path.name == 'vanished.jpg':
                path.unlink()
            return real_stat(path, *args, **kwargs)

        def is_file_without_stat(path, *args, **kwargs):
            if path.name == 'vanished.jpg':
                return True
            return real_is_file(path, *args, **kwargs)

        with patch.object(Path, 'stat', stat_after_disappearing), patch.object(
            Path, 'is_file', is_file_without_stat
        ):
            output = self.sweep()

        self.assertFalse(vanished.exists())
        self.assertFalse(orphan.exists())
        self.assertNotIn('Eliminado: socios/vanished.jpg', output)
        self.assertIn('Eliminado: socios/z_orphan.jpg', output)
        self.assertIn('Archivos revisados: 2, eliminados: 1, conservados: 0.', output)

    def test_s1_a_failed_reference_read_keeps_the_file_and_reports_it(self):
        from django.db import OperationalError

        locked = self.write_photo('locked.jpg')
        stdout = io.StringIO()
        stderr = io.StringIO()

        def fail_filter(*args, **kwargs):
            raise OperationalError('database is locked')

        with patch.object(Member.objects, 'filter', fail_filter):
            call_command('members_sweep_photos', stdout=stdout, stderr=stderr)

        self.assertTrue(locked.exists())
        self.assertNotIn('Eliminado:', stdout.getvalue())
        lines = stderr.getvalue().splitlines()
        self.assertEqual(len(lines), 1)
        self.assertIn('socios/locked.jpg', lines[0])
        self.assertIn(
            'Archivos revisados: 1, eliminados: 0, conservados: 1.',
            stdout.getvalue(),
        )

    def test_s2_an_out_of_range_mark_is_reclaimed(self):
        stale = self.write_photo('badpid.jpg')
        marker = (
            Path(self.media_temp.name)
            / '.photo-uploads'
            / f'{PHOTO_DIRECTORY}/badpid.jpg.uploading'
        )
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text('1' + '0' * 30, encoding='ascii')

        output = self.sweep(all=True)

        self.assertFalse(stale.exists())
        self.assertFalse(marker.exists())
        self.assertIn('Eliminado: socios/badpid.jpg', output)

    def test_s3_a_mark_write_failure_does_not_fail_the_upload(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        from apps.members.tests.test_photos import image_bytes

        real_write_text = Path.write_text

        def fail_on_mark(path, *args, **kwargs):
            if str(path).endswith('.uploading'):
                raise OSError('read-only media')
            return real_write_text(path, *args, **kwargs)

        self.login(self.admin)
        with patch.object(Path, 'write_text', fail_on_mark):
            with self.assertLogs('apps.members.photos', level='WARNING') as captured:
                response = self.client.post(
                    f'/api/members/{self.member.pk}/photo/',
                    {
                        'photo': SimpleUploadedFile(
                            'ok.png', image_bytes(), content_type='image/png'
                        )
                    },
                )

        self.assertEqual(response.status_code, 200)
        self.member.refresh_from_db()
        self.assertTrue(self.member.photo)
        stored_path = Path(settings.MEDIA_ROOT) / self.member.photo.name
        self.assertTrue(stored_path.is_file())
        self.assertEqual(len(captured.records), 1)
        self.assertEqual(captured.records[0].levelname, 'WARNING')
