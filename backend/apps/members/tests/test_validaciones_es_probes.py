"""Byte-exact Spanish copy and advisory-payload probes (S1-S5, S8).

``test_mensajes_es.py`` already pins one reachable message of each class. This module
adds the byte-exact table for all 17 S4 strings plus the S5 warning text, the unchanged
DRF field defaults and declaration, and the exact ``warnings.phone`` body shape on
create and update. Every expected string below is a literal: neither the spec document
nor the implementation constants are the source of truth.
"""

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import serializers as drf_serializers

from apps.members import models as member_models
from apps.members import photos as member_photos
from apps.members import serializers as member_serializers
from apps.members.admin import MemberAdmin
from apps.members.models import Member
from apps.members.tests._shared import MemberApiTestCase, payload

MESSAGES = {  # S4/S5, verbatim
    'ADMIN_ONLY_MESSAGE': 'Solo un administrador puede cambiar el número de documento.',
    'ADMIN_ONLY_TYPE_MESSAGE': 'Solo un administrador puede cambiar el tipo de documento.',
    'CREATE_IS_ACTIVE_MESSAGE': 'No se puede establecer el estado al crear un socio.',
    'DUPLICATE_DOCUMENT_MESSAGE': 'Ya existe un socio con este tipo y número de documento.',
    'DUPLICATE_EMAIL_MESSAGE': 'Ya existe un socio con este correo electrónico.',
    'ADULT_MESSAGE': 'El socio debe tener al menos 18 años.',
    'PHONE_WARNING_MESSAGE': 'Otro socio ya usa este número de teléfono.',
}
MODEL_MESSAGES = {
    'CC_FORMAT_MESSAGE': 'El número de documento CC debe tener entre 5 y 10 dígitos.',
    'CE_FORMAT_MESSAGE': (
        'El número de documento CE debe tener como máximo 20 caracteres alfanuméricos.'
    ),
    'PHONE_FORMAT_MESSAGE': 'El teléfono debe tener 10 dígitos y empezar por 3.',
    'EMERGENCY_CONTACT_MESSAGE': (
        'El contacto de emergencia requiere nombre, apellido, teléfono y parentesco.'
    ),
}
PHOTO_MESSAGES = {
    'UPLOAD_TOO_LARGE_MESSAGE': 'La foto no puede superar 5 MB.',
    'OUTPUT_TOO_LARGE_MESSAGE': 'La foto procesada no puede superar 5 MB.',
    'UNSUPPORTED_FORMAT_MESSAGE': (
        'Formato de imagen no soportado: no se admite HEIC; usá JPEG, PNG o WebP.'
    ),
    'DECOMPRESSION_BOMB_MESSAGE': 'La foto tiene dimensiones demasiado grandes para procesarla.',
    'PHOTO_REQUIRED_MESSAGE': 'Este campo es requerido.',
}
ADMIN_MESSAGES = {
    'DEACTIVATE_ACTION': 'Dar de baja a los socios seleccionados',
    'DEACTIVATED': 'Se dieron de baja {count} socios.',
}
CATALOG_MESSAGES = {
    'REQUIRED': 'Este campo es requerido.',
    'BLANK': 'Este campo no puede estar en blanco.',
}


class MessageExactnessTests(MemberApiTestCase):
    def test_every_message_is_the_exact_spanish_string(self):
        for name, expected in MESSAGES.items():
            with self.subTest(module='serializers', name=name):
                self.assertEqual(getattr(member_serializers, name), expected)
        for name, expected in MODEL_MESSAGES.items():
            with self.subTest(module='models', name=name):
                self.assertEqual(getattr(member_models, name), expected)
        for name, expected in PHOTO_MESSAGES.items():
            with self.subTest(module='photos', name=name):
                self.assertEqual(getattr(member_photos, name), expected)
        self.assertEqual(
            MemberAdmin.deactivate_members.short_description,
            ADMIN_MESSAGES['DEACTIVATE_ACTION'],
        )

    def test_admin_deactivation_message_is_the_exact_spanish_string(self):
        owner = get_user_model().objects.get(pk=self.admin.pk)
        owner.is_staff = True
        owner.is_superuser = True
        owner.save(update_fields=['is_staff', 'is_superuser'])
        self.login(owner)
        response = self.client.post(
            reverse('admin:members_member_changelist'),
            {
                'action': 'deactivate_members',
                '_selected_action': [str(self.member.pk)],
                'index': '0',
            },
            follow=True,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [str(message) for message in response.context['messages']],
            [ADMIN_MESSAGES['DEACTIVATED'].format(count=1)],
        )

    def test_serializer_keeps_drf_defaults_and_the_document_number_declaration(self):
        declared = member_serializers.MemberSerializer._declared_fields
        self.assertIn('document_number', declared)
        self.assertIsInstance(declared['document_number'], drf_serializers.CharField)

        fields = member_serializers.MemberSerializer().fields
        self.assertTrue(fields)
        for name, field in fields.items():
            with self.subTest(field=name):
                inherited = {}
                for cls in reversed(type(field).__mro__):
                    inherited.update(getattr(cls, 'default_error_messages', {}))
                self.assertEqual(
                    field.error_messages,
                    {key: str(value) for key, value in inherited.items()},
                )

    def test_required_and_blank_come_from_the_spanish_catalog(self):
        field = member_serializers.MemberSerializer().fields['first_name']
        self.assertEqual(field.error_messages['required'], CATALOG_MESSAGES['REQUIRED'])
        self.assertEqual(field.error_messages['blank'], CATALOG_MESSAGES['BLANK'])

        missing = member_serializers.MemberSerializer(data={})
        self.assertFalse(missing.is_valid())
        self.assertEqual(missing.errors['first_name'], [CATALOG_MESSAGES['REQUIRED']])

        blank = member_serializers.MemberSerializer(data=payload(first_name=''))
        self.assertFalse(blank.is_valid())
        self.assertEqual(blank.errors['first_name'], [CATALOG_MESSAGES['BLANK']])


class PhoneWarningShapeTests(MemberApiTestCase):
    def test_create_and_update_carry_the_same_shape_and_stay_absent_without_duplicate(self):
        warning = {'phone': [MESSAGES['PHONE_WARNING_MESSAGE']]}
        before = Member.objects.count()

        created = self.post_member(self.admin, document_number='99888')
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()['warnings'], warning)

        unique = self.post_member(
            self.admin, document_number='77777', phone='3105551234'
        )
        self.assertEqual(unique.status_code, 201)
        self.assertNotIn('warnings', unique.json())

        updated = self.patch_member(self.admin, phone='3105551234')
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()['warnings'], warning)
        self.assertEqual(updated.json()['phone'], '3105551234')

        clean_update = self.patch_member(self.admin, first_name='Cambio')
        self.assertEqual(clean_update.status_code, 200)
        self.assertNotIn('warnings', clean_update.json())

        self.assertEqual(Member.objects.count(), before + 2)

    def test_rejected_duplicate_phone_write_changes_no_row(self):
        before = self.snapshot()
        before_count = Member.objects.count()

        rejected_create = self.post_member(self.admin, document_number='12345')
        self.assertEqual(rejected_create.status_code, 400)
        self.assertEqual(
            rejected_create.json(),
            {'document_number': [MESSAGES['DUPLICATE_DOCUMENT_MESSAGE']]},
        )
        self.assertNotIn('warnings', rejected_create.json())

        rejected_update = self.patch_member(
            self.admin, phone='3105551234', document_number='BADDOC'
        )
        self.assertEqual(rejected_update.status_code, 400)
        self.assertEqual(
            rejected_update.json(),
            {'document_number': [MODEL_MESSAGES['CC_FORMAT_MESSAGE']]},
        )
        self.assertNotIn('warnings', rejected_update.json())

        self.assertEqual(Member.objects.count(), before_count)
        self.assertEqual(self.snapshot(), before)
