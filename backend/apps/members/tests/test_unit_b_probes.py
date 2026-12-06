"""Unit B probes for issue #72 (S8-S10): both phone fields and the birth-date copy.

The API probes go through /api/members/ on POST and PATCH; the model probes go
through ``full_clean()``, which is the Django admin path. Expected messages are
literals, not imports from the implementation, so a copy change fails here.
"""

from datetime import date

from django.core.exceptions import ValidationError
from django.test import TestCase

from apps.members.models import Member
from apps.members.tests._shared import PHONE_WARNING, MemberApiTestCase, payload
from apps.members.tests.test_models import create_member

EMERGENCY_PHONE_FORMAT_BODY = {
    'emergency_contact_phone': ['El teléfono debe tener 10 dígitos y empezar por 3.']
}
PHONE_FORMAT_BODY = {'phone': ['El teléfono debe tener 10 dígitos y empezar por 3.']}
BLANK_DATE_BODY = {'birth_date': ['Este campo no puede estar en blanco.']}
INVALID_DATE_BODY = {
    'birth_date': [
        'Fecha con formato erróneo. Use uno de los siguientes formatos en su lugar: '
        'YYYY-MM-DD.'
    ]
}

# The member-phone rule rejects these shapes (S16); S8 gives the emergency
# contact the same rule, including its boundaries.
INVALID_EMERGENCY_PHONES = (
    'no-es-un-telefono',
    '1234567890',
    '300123456',
    '30012345678',
    '+57 300 123 456',
)
VALID_EMERGENCY_PHONES = (
    ('3001234567', '3001234567'),
    ('+57 (300) 987-6543', '3009876543'),
    ('0057-3001234567', '3001234567'),
    ('3999999999', '3999999999'),
)


class EmergencyPhoneApiProbes(MemberApiTestCase):
    """S8/S10: field-keyed 400s on create and edit, no silent data loss."""

    def stored(self):
        member = Member.objects.get(pk=self.member.pk)
        return {
            field.name: getattr(member, field.name)
            for field in Member._meta.concrete_fields
        }

    def test_post_rejects_every_invalid_emergency_phone_shape_without_saving(self):
        before = Member.objects.count()
        for raw in INVALID_EMERGENCY_PHONES:
            with self.subTest(raw=raw):
                response = self.post_member(
                    self.admin, document_number='99888', emergency_contact_phone=raw
                )
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), EMERGENCY_PHONE_FORMAT_BODY)
        self.assertEqual(Member.objects.count(), before)

    def test_patch_with_bad_emergency_phone_loses_no_other_edit(self):
        before = self.stored()
        response = self.patch_member(
            self.admin,
            first_name='Cambio',
            last_name='Nuevo',
            document_number='99888',
            phone='+57 311 222 3344',
            emergency_contact_phone='no-es-un-telefono',
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), EMERGENCY_PHONE_FORMAT_BODY)
        self.assertEqual(self.stored(), before)

    def test_legacy_garbage_in_the_field_names_itself_and_keeps_the_row(self):
        # The four old rows are never rewritten: save() still accepts bad
        # values. The member card resends all 11 fields on every PATCH, so
        # the bad stored value reaches its validator and must name itself.
        Member.objects.filter(pk=self.member.pk).update(
            emergency_contact_phone='no-es-un-telefono'
        )
        before = self.stored()
        response = self.patch_member(
            self.admin,
            **payload(first_name='Cambio', emergency_contact_phone='no-es-un-telefono'),
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), EMERGENCY_PHONE_FORMAT_BODY)
        self.assertEqual(self.stored(), before)

    def test_valid_emergency_phone_is_normalized_and_shared_without_advisory(self):
        before = Member.objects.count()
        created = self.post_member(
            self.admin,
            document_number='99888',
            emergency_contact_phone='+57 (300) 987-6543',
        )
        self.assertEqual(created.status_code, 201)
        body = created.json()
        self.assertEqual(body['emergency_contact_phone'], '3009876543')
        # The plain phone keeps its duplicate warning: the two fields are
        # independent and H3 adds nothing to that advisory path.
        self.assertEqual(body['warnings'], {'phone': [PHONE_WARNING]})
        stored = Member.objects.get(pk=body['id'])
        self.assertEqual(stored.emergency_contact_phone, '3009876543')
        self.assertEqual(body['phone'], '3001234567')

        shared = self.post_member(
            self.admin,
            document_number='77777',
            phone='3105551234',
            emergency_contact_phone='3009876543',
        )
        self.assertEqual(shared.status_code, 201)
        self.assertNotIn('warnings', shared.json())
        self.assertEqual(shared.json()['emergency_contact_phone'], '3009876543')
        self.assertEqual(Member.objects.count(), before + 2)

    def test_valid_shapes_are_accepted_and_stored_normalized(self):
        for raw, expected in VALID_EMERGENCY_PHONES:
            with self.subTest(raw=raw):
                response = self.patch_member(
                    self.admin,
                    emergency_contact_phone=raw,
                    document_number='99888',
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()['emergency_contact_phone'], expected)
                self.member.refresh_from_db()
                self.assertEqual(self.member.emergency_contact_phone, expected)

    def test_both_phone_fields_keep_separate_field_errors(self):
        before = Member.objects.count()
        snapshot = self.stored()
        response = self.post_member(
            self.admin,
            document_number='99888',
            phone='1234',
            emergency_contact_phone='no-es-un-telefono',
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json(), {**PHONE_FORMAT_BODY, **EMERGENCY_PHONE_FORMAT_BODY}
        )
        self.assertEqual(Member.objects.count(), before)

        only_phone = self.post_member(
            self.admin, document_number='99888', phone='1234'
        )
        self.assertEqual(only_phone.status_code, 400)
        self.assertEqual(only_phone.json(), PHONE_FORMAT_BODY)

        only_emergency = self.post_member(
            self.admin, document_number='99888', emergency_contact_phone='1234'
        )
        self.assertEqual(only_emergency.status_code, 400)
        self.assertEqual(only_emergency.json(), EMERGENCY_PHONE_FORMAT_BODY)
        self.assertEqual(self.stored(), snapshot)


class BirthDateApiProbes(MemberApiTestCase):
    """S9/S10: only the wording for an empty value changes."""

    def stored(self):
        member = Member.objects.get(pk=self.member.pk)
        return {
            field.name: getattr(member, field.name)
            for field in Member._meta.concrete_fields
        }

    def test_post_empty_birth_date_answers_blank_message_and_saves_nothing(self):
        before = Member.objects.count()
        response = self.post_member(self.admin, document_number='99888', birth_date='')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), BLANK_DATE_BODY)
        self.assertEqual(Member.objects.count(), before)

    def test_patch_empty_birth_date_answers_blank_message_and_keeps_the_row(self):
        before = self.stored()
        response = self.patch_member(
            self.admin, birth_date='', first_name='Cambio'
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), BLANK_DATE_BODY)
        self.assertEqual(self.stored(), before)

    def test_unparseable_birth_dates_keep_the_format_message(self):
        before = Member.objects.count()
        snapshot = self.stored()
        for raw in ('no-es-fecha', '31/02/1990'):
            with self.subTest(raw=raw):
                created = self.post_member(
                    self.admin, document_number='99888', birth_date=raw
                )
                self.assertEqual(created.status_code, 400)
                self.assertEqual(created.json(), INVALID_DATE_BODY)
                patched = self.patch_member(self.admin, birth_date=raw)
                self.assertEqual(patched.status_code, 400)
                self.assertEqual(patched.json(), INVALID_DATE_BODY)
        self.assertEqual(Member.objects.count(), before)
        self.assertEqual(self.stored(), snapshot)

    def test_valid_birth_date_still_saves(self):
        response = self.post_member(
            self.admin, document_number='99888', birth_date='1985-06-15'
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()['birth_date'], '1985-06-15')
        self.assertEqual(
            Member.objects.get(pk=response.json()['id']).birth_date, date(1985, 6, 15)
        )


class EmergencyPhoneModelProbes(TestCase):
    """S8/S10: the Django admin path enforces the same field-keyed rule."""

    def test_clean_rejects_every_invalid_emergency_phone_shape(self):
        member = create_member()
        for raw in INVALID_EMERGENCY_PHONES:
            with self.subTest(raw=raw):
                member.emergency_contact_phone = raw
                with self.assertRaises(ValidationError) as raised:
                    member.full_clean()
                self.assertEqual(
                    raised.exception.message_dict, EMERGENCY_PHONE_FORMAT_BODY
                )

    def test_save_normalizes_the_emergency_phone_like_the_member_phone(self):
        member = create_member(
            phone='+57 (310) 555-1234',
            emergency_contact_phone='+57 (300) 987-6543',
        )
        member.refresh_from_db()
        self.assertEqual(member.phone, '3105551234')
        self.assertEqual(member.emergency_contact_phone, '3009876543')

    def test_clean_normalizes_before_validating_and_keeps_duplicates_legal(self):
        first = create_member(emergency_contact_phone='+57 (300) 987-6543')
        first.emergency_contact_phone = '0057-3009876543'
        first.clean()
        self.assertEqual(first.emergency_contact_phone, '3009876543')
        second = create_member(
            document_number='AB123',
            document_type=Member.DocumentType.CE,
            phone='3105551234',
            emergency_contact_phone='3009876543',
        )
        second.full_clean()
        self.assertEqual(first.emergency_contact_phone, second.emergency_contact_phone)
