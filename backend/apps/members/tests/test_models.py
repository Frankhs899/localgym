"""Model-level tests for the members domain (issue #5, slice 1).

The rules asserted here are the domain-level ones: normalization helpers,
the per-type document constraint, audit defaults and the single deactivation
path. Serializer-level validation and API permissions belong to a later unit.
"""

from datetime import date

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import NON_FIELD_ERRORS, ValidationError
from django.db import IntegrityError, transaction
from django.test import SimpleTestCase, TestCase

from apps.members.admin import MemberAdmin
from apps.members.models import (
    Member,
    is_adult,
    normalize_document_number,
    normalize_phone_number,
)


def create_member(**overrides):
    """Persist a valid member; overrides exercise one rule at a time."""
    fields = {
        'first_name': 'Ana',
        'last_name': 'Pérez',
        'document_type': Member.DocumentType.CC,
        'document_number': '12345',
        'phone': '3001234567',
        'email': '',
        'birth_date': date(1990, 5, 4),
        'emergency_contact_first_name': 'Luis',
        'emergency_contact_last_name': 'Pérez',
        'emergency_contact_phone': '3009876543',
        'emergency_contact_relationship': 'Hermano',
    }
    fields.update(overrides)
    return Member.objects.create(**fields)


class DocumentNormalizationTests(SimpleTestCase):
    def test_document_number_normalization_strips_trim_case_and_separators(self):
        cases = (
            ('  cc. 12 345  ', 'CC12345'),
            ('CC-12,345', 'CC12345'),
            ('ce / ab.12-34,56', 'CEAB123456'),
            ('CC.(12)_345', 'CC12345'),
            ('cc12345', 'CC12345'),
        )
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(normalize_document_number(raw), expected)

    def test_document_number_normalization_is_idempotent(self):
        normalized = normalize_document_number(' cc. 12-345 ')
        self.assertEqual(normalized, 'CC12345')
        self.assertEqual(normalize_document_number(normalized), 'CC12345')


class PhoneNormalizationTests(SimpleTestCase):
    def test_phone_number_normalization_strips_separators(self):
        cases = (
            (' 300 123 4567 ', '3001234567'),
            ('300-123-4567', '3001234567'),
            ('(300) 123.4567', '3001234567'),
            ('300/123_4567', '3001234567'),
        )
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(normalize_phone_number(raw), expected)

    def test_phone_number_normalization_removes_only_explicit_colombian_prefixes(self):
        cases = (
            ('+57 300 123 4567', '3001234567'),
            ('+573001234567', '3001234567'),
            ('0057-3001234567', '3001234567'),
            ('+57 (300) 123-4567', '3001234567'),
            ('573001234567', '573001234567'),
        )
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(normalize_phone_number(raw), expected)

    def test_phone_number_normalization_is_idempotent(self):
        normalized = normalize_phone_number('+57 (300) 123-4567')
        self.assertEqual(normalized, '3001234567')
        self.assertEqual(normalize_phone_number(normalized), '3001234567')


class AgeHelperTests(SimpleTestCase):
    def test_is_adult_uses_the_exact_eighteen_year_boundary(self):
        today = date(2026, 11, 29)
        self.assertTrue(is_adult(date(2008, 11, 29), today))
        self.assertFalse(is_adult(date(2008, 11, 30), today))


class MemberDocumentTests(TestCase):
    def test_document_number_is_normalized_on_write(self):
        member = create_member(document_number=' cc-12.345 ')
        member.refresh_from_db()
        self.assertEqual(member.document_number, 'CC12345')

    def test_document_number_is_unique_per_type(self):
        create_member(document_number='CC 12.345')
        with transaction.atomic():
            with self.assertRaises(IntegrityError):
                create_member(document_number='cc-12,345', phone='3009999999')

    def test_same_document_number_is_allowed_for_another_type(self):
        create_member(document_number='12345')
        other = create_member(
            document_type=Member.DocumentType.CE,
            document_number='12345',
            phone='3009999999',
        )
        self.assertEqual(Member.objects.count(), 2)
        self.assertEqual(other.document_number, '12345')


class MemberContactTests(TestCase):
    def test_phone_number_is_normalized_on_write_and_is_not_unique(self):
        first = create_member(phone='+57 (300) 123-4567')
        second = create_member(
            document_type=Member.DocumentType.CE,
            document_number='AB123',
            phone='3001234567',
        )
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.phone, '3001234567')
        self.assertEqual(second.phone, '3001234567')

    def test_emergency_contact_fields_are_stored(self):
        member = create_member(
            emergency_contact_first_name='María',
            emergency_contact_last_name='Gómez',
            emergency_contact_phone='3001112233',
            emergency_contact_relationship='Madre',
        )
        member.refresh_from_db()
        self.assertEqual(member.emergency_contact_first_name, 'María')
        self.assertEqual(member.emergency_contact_last_name, 'Gómez')
        self.assertEqual(member.emergency_contact_phone, '3001112233')
        self.assertEqual(member.emergency_contact_relationship, 'Madre')


class MemberAuditTests(TestCase):
    def test_created_by_is_nullable_for_system_records(self):
        member = create_member()
        member.refresh_from_db()
        self.assertIsNone(member.created_by)
        self.assertIsNone(member.updated_by)

    def test_audit_fields_record_actor_and_timestamps(self):
        actor = get_user_model().objects.create_user(
            username='reception',
            password='irrelevant',
            first_name='Recep',
            last_name='ción',
            phone='3000000000',
            role='recepcion',
        )
        member = create_member(created_by=actor, updated_by=actor)
        stored = Member.objects.get(pk=member.pk)
        self.assertEqual(stored.created_by_id, actor.pk)
        self.assertEqual(stored.updated_by_id, actor.pk)
        self.assertIsNotNone(stored.created_at)
        self.assertIsNotNone(stored.updated_at)

    def test_deactivate_sets_inactive_and_records_actor_without_deleting(self):
        actor = get_user_model().objects.create_user(
            username='admin',
            password='irrelevant',
            first_name='Due',
            last_name='ño',
            phone='3000000001',
            role='admin',
        )
        member = create_member(created_by=actor)
        member.deactivate(actor)
        stored = Member.objects.get(pk=member.pk)
        self.assertFalse(stored.is_active)
        self.assertEqual(stored.updated_by_id, actor.pk)
        self.assertEqual(stored.created_by_id, actor.pk)
        self.assertIsNotNone(stored.updated_at)
        self.assertEqual(Member.objects.count(), 1)


class MemberValidationTests(TestCase):
    """Model-level rules shared by the API and Django admin (S8, S16, S19)."""

    def test_clean_enforces_document_format_per_type(self):
        cc = create_member(document_number='BADDOC')
        with self.assertRaises(ValidationError) as raised:
            cc.full_clean()
        self.assertEqual(
            raised.exception.message_dict['document_number'],
            ['El número de documento CC debe tener entre 5 y 10 dígitos.'],
        )
        ce = create_member(
            document_type=Member.DocumentType.CE,
            document_number='AB123',
            phone='3009999999',
        )
        ce.document_number = 'A' * 21
        with self.assertRaises(ValidationError) as raised:
            ce.full_clean()
        self.assertIn(
            'El número de documento CE debe tener como máximo 20 caracteres alfanuméricos.',
            raised.exception.message_dict['document_number'],
        )

    def test_clean_enforces_phone_format(self):
        member = create_member(phone='1234567890')
        with self.assertRaises(ValidationError) as raised:
            member.full_clean()
        self.assertEqual(
            raised.exception.message_dict['phone'],
            ['El teléfono debe tener 10 dígitos y empezar por 3.'],
        )

    def test_clean_enforces_complete_emergency_contact(self):
        member = create_member()
        member.emergency_contact_relationship = '   '
        with self.assertRaises(ValidationError) as raised:
            member.full_clean()
        self.assertEqual(
            raised.exception.message_dict[NON_FIELD_ERRORS],
            [
                'El contacto de emergencia requiere nombre, apellido, teléfono y parentesco.'
            ],
        )

    def test_clean_normalizes_before_validating(self):
        fields = {
            'first_name': 'Ana',
            'last_name': 'Pérez',
            'document_type': Member.DocumentType.CC,
            'document_number': ' 12-345 ',
            'phone': '+57 (300) 123-4567',
            'email': '',
            'birth_date': date(1990, 5, 4),
            'emergency_contact_first_name': 'Luis',
            'emergency_contact_last_name': 'Pérez',
            'emergency_contact_phone': '3009876543',
            'emergency_contact_relationship': 'Hermano',
        }
        member = Member(**fields)
        member.clean()
        self.assertEqual(member.document_number, '12345')
        self.assertEqual(member.phone, '3001234567')


class MemberAdminDeactivationProbe(SimpleTestCase):
    """The admin must not offer a second, un-audited state write (S25/S32)."""

    def test_is_active_is_readonly(self):
        model_admin = MemberAdmin(Member, admin.site)
        self.assertIn('is_active', model_admin.get_readonly_fields(request=None))

    def test_explicit_action_has_a_clear_english_label(self):
        self.assertIn('deactivate_members', MemberAdmin.actions)
        self.assertEqual(
            MemberAdmin.deactivate_members.short_description,
            'Dar de baja a los socios seleccionados',
        )
