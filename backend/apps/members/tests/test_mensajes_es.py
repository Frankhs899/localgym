"""Guard for the Spanish validation messages the members API returns (S3-S5, S8)."""

# A field declared with an English `error_messages` silently defeats DRF's `es` catalog.

import tempfile
from datetime import date
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings

from apps.members.tests._shared import MEMBERS_URL, MemberApiTestCase, payload


class SpanishMessagesGuardTests(MemberApiTestCase):
    """One pinned message of each class: DRF default, business, model and photo."""

    def setUp(self):
        super().setUp()
        self.media_temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_temp.cleanup)
        media_override = override_settings(MEDIA_ROOT=self.media_temp.name)
        media_override.enable()
        self.addCleanup(media_override.disable)

    def test_each_message_class_reaches_the_client_in_spanish(self):
        missing_first_name = payload()
        missing_first_name.pop('first_name')

        def missing_required():
            self.login(self.admin)
            return self.client.post(
                MEMBERS_URL, missing_first_name, content_type='application/json'
            )

        def missing_photo():
            self.login(self.admin)
            return self.client.post(f'{MEMBERS_URL}{self.member.pk}/photo/', {})

        def underage():
            with patch('apps.members.models.timezone.localdate', return_value=date(2026, 11, 29)):
                return self.post_member(
                    self.admin, document_number='99888', birth_date='2008-11-30'
                )

        def bad_model_phone():
            self.member.phone = '1234567890'
            with self.assertRaises(ValidationError) as raised:
                self.member.full_clean()
            return raised.exception.message_dict

        def oversized_photo():
            self.login(self.admin)
            upload = SimpleUploadedFile(
                'big.png', b'\x00' * (5 * 1024 * 1024 + 1), content_type='image/png'
            )
            return self.client.post(f'{MEMBERS_URL}{self.member.pk}/photo/', {'photo': upload})

        cases = (
            (
                'drf default', missing_required, 400,
                {'first_name': ['Este campo es requerido.']},
            ),
            (
                'photo required', missing_photo, 400,
                {'photo': ['Este campo es requerido.']},
            ),
            (
                'business rule', underage, 400,
                {'birth_date': ['El socio debe tener al menos 18 años.']},
            ),
            (
                'model rule', bad_model_phone, None,
                {'phone': ['El teléfono debe tener 10 dígitos y empezar por 3.']},
            ),
            (
                'photo rule', oversized_photo, 400,
                {'photo': ['La foto no puede superar 5 MB.']},
            ),
        )
        for label, probe, status, expected in cases:
            with self.subTest(label=label):
                result = probe()
                if status is None:
                    self.assertEqual(result, expected)
                else:
                    self.assertEqual(result.status_code, status)
                    self.assertEqual(result.json(), expected)
