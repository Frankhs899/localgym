"""L13 probes (S13): an unrelated save() must not rewrite document or phone.

R3-1 (S11) fixed the emergency phone; L13 extends the same rule to
``document_number`` and ``phone``: normalize only a new member or a value the
caller actually writes. Every persistence assertion re-reads the database, so
a silent rewrite fails even when the in-memory attribute looks right. The
expected bodies are literals, not imports from the implementation, so a copy
change fails here too.

A CC document is digits only, so the legacy document shape here is a
punctuated number (``99.888``), not a lettered one. The API legacy probe
plants only the phone: a partial PATCH of another field on a row with a
legacy *document* is already refused by the serializer's format check on the
stored value, which is the documented blocking consequence for old rows and
out of scope here.
"""

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from apps.members.models import Member
from apps.members.tests._shared import (
    CC_FORMAT_BODY,
    DOCUMENT_DUPLICATE_BODY,
    PHONE_FORMAT_BODY,
    MemberApiTestCase,
)
from apps.members.tests.test_models import create_member

BLANK_DOCUMENT_BODY = {
    'document_number': ['Este campo no puede estar en blanco.']
}
BLANK_PHONE_BODY = {'phone': ['Este campo no puede estar en blanco.']}

# Legacy shapes each field would rewrite if save() normalized unconditionally.
LEGACY_DOCUMENT_NUMBER = '99.888'
LEGACY_PHONE = '+57 (300) 987-6543'


class UnrelatedSaveModelProbes(TestCase):
    """S13: an unrelated save() leaves the stored fields byte-for-byte."""

    def plant_legacy_row(self):
        member = create_member()
        # .update() bypasses save(), planting the legacy shape exactly.
        Member.objects.filter(pk=member.pk).update(
            document_number=LEGACY_DOCUMENT_NUMBER,
            phone=LEGACY_PHONE,
        )
        member.refresh_from_db()
        return member

    def test_unrelated_save_keeps_document_and_phone_byte_for_byte(self):
        member = self.plant_legacy_row()
        member.first_name = 'Cambio'
        member.save()
        stored = Member.objects.get(pk=member.pk)
        self.assertEqual(stored.first_name, 'Cambio')
        self.assertEqual(stored.document_number, LEGACY_DOCUMENT_NUMBER)
        self.assertEqual(stored.phone, LEGACY_PHONE)

    def test_missing_stored_row_is_treated_as_new_and_normalizes(self):
        # .first() returning None means no stored row: treat as new.
        member = self.plant_legacy_row()
        Member.objects.filter(pk=member.pk).delete()
        member.save()
        stored = Member.objects.get(pk=member.pk)
        self.assertEqual(stored.document_number, '99888')
        self.assertEqual(stored.phone, '3009876543')


class NormalizationPreservedModelProbes(TestCase):
    """PRESERVE: the S10/S16 rules keep working on the model path."""

    def test_create_normalizes_both_fields(self):
        member = create_member(
            document_number='99.888',
            phone='+57 (300) 987-6543',
        )
        member.refresh_from_db()
        self.assertEqual(member.document_number, '99888')
        self.assertEqual(member.phone, '3009876543')

    def test_writing_either_field_normalizes_the_new_value(self):
        member = create_member()
        member.document_number = '99.888'
        member.phone = '+57 (300) 987-6543'
        member.save()
        member.refresh_from_db()
        self.assertEqual(member.document_number, '99888')
        self.assertEqual(member.phone, '3009876543')

    def test_differently_formatted_but_equivalent_value_lands_normalized(self):
        member = create_member()
        member.phone = '+57 (300) 123-4567'
        member.save()
        member.refresh_from_db()
        self.assertEqual(member.phone, '3001234567')

    def test_document_uniqueness_keeps_its_verdict_in_either_shape(self):
        create_member(document_number='99888')
        for raw in ('99888', '99.888'):
            with self.subTest(raw=raw):
                with transaction.atomic():
                    with self.assertRaises(IntegrityError):
                        create_member(
                            document_number=raw, phone='3009999999'
                        )

    def test_clean_keeps_its_verdicts_for_blank_and_invalid_values(self):
        member = create_member()
        member.phone = '1234'
        with self.assertRaises(ValidationError) as raised:
            member.clean()
        self.assertEqual(raised.exception.message_dict, PHONE_FORMAT_BODY)

        other = create_member(document_number='54321')
        other.document_number = '123'
        with self.assertRaises(ValidationError) as raised:
            other.clean()
        self.assertEqual(raised.exception.message_dict, CC_FORMAT_BODY)


class UnrelatedEditApiProbes(MemberApiTestCase):
    """S13: the API edit of another field keeps the stored row intact."""

    def stored(self):
        member = Member.objects.get(pk=self.member.pk)
        return {
            field.name: getattr(member, field.name)
            for field in Member._meta.concrete_fields
        }

    def test_patch_of_another_field_keeps_the_stored_phone_byte_for_byte(self):
        Member.objects.filter(pk=self.member.pk).update(phone=LEGACY_PHONE)
        before = self.stored()
        response = self.patch_member(self.admin, first_name='Cambio')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['phone'], LEGACY_PHONE)
        self.member.refresh_from_db()
        self.assertEqual(self.member.first_name, 'Cambio')
        self.assertEqual(self.member.phone, LEGACY_PHONE)
        untouched = ('first_name', 'updated_at', 'updated_by')
        self.assertEqual(
            {key: value for key, value in self.stored().items() if key not in untouched},
            {key: value for key, value in before.items() if key not in untouched},
        )

    def test_resending_the_document_in_another_shape_lands_normalized(self):
        response = self.patch_member(self.admin, document_number='12.345')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['document_number'], '12345')
        self.member.refresh_from_db()
        self.assertEqual(self.member.document_number, '12345')


class NormalizationPreservedApiProbes(MemberApiTestCase):
    """PRESERVE: the serializer rules keep working on the API path."""

    def test_create_normalizes_both_fields(self):
        created = self.post_member(
            self.admin,
            document_number='9.988-8',
            phone='+57 311 222 3344',
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()['document_number'], '99888')
        self.assertEqual(created.json()['phone'], '3112223344')

    def test_patch_that_changes_either_field_normalizes_the_new_value(self):
        patched = self.patch_member(
            self.admin,
            document_number='99.888',
            phone='+57 (300) 987-6543',
        )
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()['document_number'], '99888')
        self.assertEqual(patched.json()['phone'], '3009876543')

    def test_differently_formatted_but_equivalent_phone_lands_normalized(self):
        patched = self.patch_member(self.admin, phone='+57 (300) 123-4567')
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()['phone'], '3001234567')

    def test_duplicate_document_keeps_its_verdict_in_either_shape(self):
        duplicate = self.post_member(self.admin, document_number='12345')
        self.assertEqual(duplicate.status_code, 400)
        self.assertEqual(duplicate.json(), DOCUMENT_DUPLICATE_BODY)
        restated = self.post_member(self.admin, document_number='12.345')
        self.assertEqual(restated.status_code, 400)
        self.assertEqual(restated.json(), DOCUMENT_DUPLICATE_BODY)

    def test_blank_and_invalid_values_keep_their_verdicts(self):
        before = Member.objects.count()
        invalid_phone = self.patch_member(self.admin, phone='1234')
        self.assertEqual(invalid_phone.status_code, 400)
        self.assertEqual(invalid_phone.json(), PHONE_FORMAT_BODY)
        invalid_document = self.post_member(self.admin, document_number='123')
        self.assertEqual(invalid_document.status_code, 400)
        self.assertEqual(invalid_document.json(), CC_FORMAT_BODY)
        blank_document = self.post_member(self.admin, document_number='')
        self.assertEqual(blank_document.status_code, 400)
        self.assertEqual(blank_document.json(), BLANK_DOCUMENT_BODY)
        blank_phone = self.post_member(self.admin, phone='')
        self.assertEqual(blank_phone.status_code, 400)
        self.assertEqual(blank_phone.json(), BLANK_PHONE_BODY)
        self.assertEqual(Member.objects.count(), before)
