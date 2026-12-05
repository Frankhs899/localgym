"""One log line per processed member photo upload (issue #63, T6/S6).

The assertions go through the public upload endpoint: they inspect the emitted
log records, not the processing module's internals. MEDIA_ROOT is a fresh
system-temp directory for each test, as in test_photos.py.
"""

import threading
from unittest.mock import patch

from apps.members.tests.test_photos import PhotoApiTestCase, image_bytes, stored_image


class PhotoLoggingTests(PhotoApiTestCase):
    def test_s6_a_successful_upload_emits_one_info_line_with_all_upload_facts(self):
        raw = image_bytes('PNG', size=(1200, 600))

        with self.assertLogs('apps.members.photos', level='INFO') as captured:
            response = self.upload(raw, name='logged.png')

        self.assertEqual(response.status_code, 200)
        _, _, facts = stored_image(self.member)
        self.assertEqual(facts['size'], (800, 400))
        self.assertEqual(len(captured.records), 1)
        record = captured.records[0]
        self.assertEqual(record.levelname, 'INFO')
        message = record.getMessage()
        self.assertIn(f'member_id={self.member.pk}', message)
        self.assertIn(f'input_bytes={len(raw)}', message)
        self.assertIn('source_dimensions=1200x600', message)
        self.assertIn('output_dimensions=800x400', message)
        self.assertRegex(message, r'duration_ms=\d+(?:\.\d+)?')

    def test_s6_source_dimensions_are_the_real_jpeg_dimensions_before_draft(self):
        raw = image_bytes('JPEG', size=(4000, 3000))

        with self.assertLogs('apps.members.photos', level='INFO') as captured:
            response = self.upload(raw, name='big.jpg', content_type='image/jpeg')

        self.assertEqual(response.status_code, 200)
        _, _, facts = stored_image(self.member)
        self.assertEqual(facts['size'], (800, 600))
        self.assertEqual(len(captured.records), 1)
        message = captured.records[0].getMessage()
        self.assertIn('source_dimensions=4000x3000', message)
        self.assertIn('output_dimensions=800x600', message)

    def test_s6_a_slow_upload_emits_one_warning_line_with_the_same_facts(self):
        raw = image_bytes('PNG', size=(1200, 600))

        with patch('apps.members.photos.SLOW_PROCESSING_SECONDS', 0):
            with self.assertLogs('apps.members.photos', level='WARNING') as captured:
                response = self.upload(raw, name='slow.png')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(captured.records), 1)
        record = captured.records[0]
        self.assertEqual(record.levelname, 'WARNING')
        message = record.getMessage()
        self.assertIn(f'member_id={self.member.pk}', message)
        self.assertIn(f'input_bytes={len(raw)}', message)
        self.assertIn('source_dimensions=1200x600', message)
        self.assertIn('output_dimensions=800x400', message)
        self.assertRegex(message, r'duration_ms=\d+(?:\.\d+)?')

    def test_s6_a_rejected_upload_emits_no_success_line(self):
        with self.assertNoLogs('apps.members.photos', level='INFO'):
            response = self.upload(b'not an image at all', name='rejected.png')

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.media_files(), [])

    def test_s3_a_busy_upload_emits_one_warning_and_keeps_the_keyed_503(self):
        from apps.members import photos

        with patch.object(
            photos, 'PROCESSING_SLOTS', threading.BoundedSemaphore(0)
        ), patch.object(photos, 'PROCESSING_WAIT_SECONDS', 0.01):
            with self.assertLogs('apps.members.photos', level='WARNING') as captured:
                response = self.upload(image_bytes(size=(120, 100)), name='busy.png')

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {'photo': [photos.PHOTO_BUSY_MESSAGE]})
        self.assertIn(photos.PHOTO_BUSY_MESSAGE.encode('utf-8'), response.content)
        self.assertEqual(len(captured.records), 1)
        record = captured.records[0]
        self.assertEqual(record.levelname, 'WARNING')
        message = record.getMessage()
        self.assertIn(f'member_id={self.member.pk}', message)
        self.assertIn('espera_segundos=0.01', message)
