"""Write-validation API tests for members (issue #5, T4/T7).

Every rule is exercised through /api/members/; ORM reads only verify the
stored row and its audit counters after a request. Specs: S8-S10, S16-S19,
S22, S31.
"""

from datetime import date
from unittest.mock import patch

from apps.members.models import Member
from apps.members.tests._shared import (
    AGE_BODY,
    CC_FORMAT_BODY,
    CE_FORMAT_BODY,
    CREATE_IS_ACTIVE_BODY,
    DOCUMENT_DUPLICATE_BODY,
    EMAIL_DUPLICATE_BODY,
    MEMBERS_URL,
    PHONE_FORMAT_BODY,
    PHONE_WARNING,
    MemberApiTestCase,
    payload,
)


class CreateValidationTests(MemberApiTestCase):
    def test_create_normalizes_values_and_records_the_actor(self):
        before = Member.objects.count()
        response = self.post_member(
            self.reception,
            document_number=' 99-888 ',
            phone='+57 (310) 555-1234',
            email='',
        )
        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertEqual(body['document_number'], '99888')
        self.assertEqual(body['phone'], '3105551234')
        self.assertEqual(body['created_by'], self.reception.pk)
        self.assertEqual(body['updated_by'], self.reception.pk)
        stored = Member.objects.get(pk=body['id'])
        self.assertEqual(stored.document_number, '99888')
        self.assertEqual(stored.phone, '3105551234')
        self.assertEqual(stored.created_by, self.reception)
        self.assertEqual(Member.objects.count(), before + 1)

    def test_create_rejects_is_active_even_when_true(self):
        before = Member.objects.count()
        response = self.post_member(
            self.admin, document_number='99888', is_active=True
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), CREATE_IS_ACTIVE_BODY)
        self.assertEqual(Member.objects.count(), before)

    def test_cc_document_requires_five_to_ten_digits(self):
        before = Member.objects.count()
        for raw in ('1234', '12345678901', 'AB123'):
            with self.subTest(raw=raw):
                response = self.post_member(self.admin, document_number=raw)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), CC_FORMAT_BODY)
                self.assertEqual(Member.objects.count(), before)

    def test_ce_document_accepts_alphanumeric_values_up_to_twenty_characters(self):
        before = Member.objects.count()
        accepted = self.post_member(
            self.admin, document_type='CE', document_number=' ab-12 '
        )
        self.assertEqual(accepted.status_code, 201)
        self.assertEqual(accepted.json()['document_number'], 'AB12')
        rejected = self.post_member(
            self.admin, document_type='CE', document_number='A' * 21
        )
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(rejected.json(), CE_FORMAT_BODY)
        self.assertEqual(Member.objects.count(), before + 1)

    def test_document_type_only_accepts_the_mvp_choices(self):
        before = Member.objects.count()
        response = self.post_member(self.admin, document_type='TI', document_number='12345')
        self.assertEqual(response.status_code, 400)
        self.assertIn('document_type', response.json())
        self.assertEqual(Member.objects.count(), before)

    def test_document_number_is_unique_per_type(self):
        before = Member.objects.count()
        duplicate = self.post_member(self.admin, document_number='12.345')
        self.assertEqual(duplicate.status_code, 400)
        self.assertEqual(duplicate.json(), DOCUMENT_DUPLICATE_BODY)
        self.assertEqual(Member.objects.count(), before)
        other_type = self.post_member(
            self.admin, document_type='CE', document_number='12345'
        )
        self.assertEqual(other_type.status_code, 201)
        self.assertEqual(other_type.json()['document_number'], '12345')
        self.assertEqual(Member.objects.count(), before + 1)

    def test_phone_is_required_and_must_be_a_colombian_mobile(self):
        before = Member.objects.count()
        missing = payload()
        missing.pop('phone')
        self.login(self.admin)
        no_phone = self.client.post(MEMBERS_URL, missing, content_type='application/json')
        self.assertEqual(no_phone.status_code, 400)
        self.assertEqual(no_phone.json(), {'phone': ['Este campo es requerido.']})
        for raw in ('1234567890', '300123456', '30012345678'):
            with self.subTest(raw=raw):
                response = self.post_member(self.admin, phone=raw, document_number='99888')
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), PHONE_FORMAT_BODY)
        self.assertEqual(Member.objects.count(), before)

    def test_duplicate_phone_warns_but_does_not_block(self):
        before = Member.objects.count()
        duplicate = self.post_member(self.admin, document_number='99888')
        self.assertEqual(duplicate.status_code, 201)
        self.assertEqual(duplicate.json()['warnings'], {'phone': [PHONE_WARNING]})
        stored = Member.objects.get(pk=duplicate.json()['id'])
        self.assertEqual(stored.phone, '3001234567')
        self.assertEqual(Member.objects.count(), before + 1)
        unique = self.post_member(
            self.admin, document_number='77777', phone='3105551234'
        )
        self.assertEqual(unique.status_code, 201)
        self.assertNotIn('warnings', unique.json())

    def test_email_is_optional_and_unique_ignoring_case(self):
        before = Member.objects.count()
        duplicate = self.post_member(
            self.admin, document_number='99888', email=' ANA@EXAMPLE.COM '
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertEqual(duplicate.json(), EMAIL_DUPLICATE_BODY)
        self.assertEqual(Member.objects.count(), before)
        blank = self.post_member(self.admin, document_number='99888', email='')
        self.assertEqual(blank.status_code, 201)
        another_blank = self.post_member(self.admin, document_number='77777', email='')
        self.assertEqual(another_blank.status_code, 201)
        fresh = self.post_member(
            self.admin, document_number='66666', email='Nuevo@Example.COM'
        )
        self.assertEqual(fresh.status_code, 201)
        self.assertEqual(fresh.json()['email'], 'nuevo@example.com')
        self.assertEqual(Member.objects.count(), before + 3)

    def test_birth_date_is_required_and_adult_only(self):
        before = Member.objects.count()
        missing = payload()
        missing.pop('birth_date')
        self.login(self.admin)
        no_date = self.client.post(MEMBERS_URL, missing, content_type='application/json')
        self.assertEqual(no_date.status_code, 400)
        self.assertEqual(no_date.json(), {'birth_date': ['Este campo es requerido.']})
        with patch('apps.members.models.timezone.localdate', return_value=date(2026, 11, 29)):
            accepted = self.post_member(
                self.admin, document_number='99888', birth_date='2008-11-29'
            )
            rejected = self.post_member(
                self.admin, document_number='77777', birth_date='2008-11-30'
            )
        self.assertEqual(accepted.status_code, 201)
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(rejected.json(), AGE_BODY)
        self.assertEqual(Member.objects.count(), before + 1)

    def test_february_29_birth_date_is_adult_only_from_march_1(self):
        with patch('apps.members.models.timezone.localdate', return_value=date(2022, 2, 28)):
            too_young = self.post_member(
                self.admin, document_number='99888', birth_date='2004-02-29'
            )
        with patch('apps.members.models.timezone.localdate', return_value=date(2022, 3, 1)):
            accepted = self.post_member(
                self.admin, document_number='77777', birth_date='2004-02-29'
            )
        self.assertEqual(too_young.status_code, 400)
        self.assertEqual(too_young.json(), AGE_BODY)
        self.assertEqual(accepted.status_code, 201)
        self.assertEqual(Member.objects.count(), 2)

    def test_emergency_contact_is_required_and_complete(self):
        before = Member.objects.count()
        incomplete = payload()
        for key in (
            'emergency_contact_first_name',
            'emergency_contact_last_name',
            'emergency_contact_phone',
            'emergency_contact_relationship',
        ):
            incomplete.pop(key)
        self.login(self.admin)
        missing = self.client.post(MEMBERS_URL, incomplete, content_type='application/json')
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(
            missing.json(),
            {key: ['Este campo es requerido.'] for key in (
                'emergency_contact_first_name',
                'emergency_contact_last_name',
                'emergency_contact_phone',
                'emergency_contact_relationship',
            )},
        )
        blank = self.post_member(self.admin, emergency_contact_relationship='')
        self.assertEqual(blank.status_code, 400)
        self.assertEqual(
            blank.json(),
            {
                'emergency_contact_relationship': [
                    'Este campo no puede estar en blanco.'
                ]
            },
        )
        self.assertEqual(Member.objects.count(), before)


class UpdateValidationTests(MemberApiTestCase):
    def test_invalid_phone_edit_is_rejected_without_touching_the_row(self):
        before = self.snapshot()
        response = self.patch_member(self.admin, phone='1234', first_name='Changed')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), PHONE_FORMAT_BODY)
        self.assertEqual(self.snapshot(), before)

    def test_duplicate_phone_edit_warns_without_blocking(self):
        other = self.post_member(self.admin, document_number='99888', phone='3105551234')
        self.assertEqual(other.status_code, 201)
        response = self.patch_member(self.admin, phone='+57 310 555 1234')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['warnings'], {'phone': [PHONE_WARNING]})
        self.member.refresh_from_db()
        self.assertEqual(self.member.phone, '3105551234')

    def test_underage_birth_date_edit_is_rejected_without_touching_the_row(self):
        before = self.snapshot()
        with patch('apps.members.models.timezone.localdate', return_value=date(2026, 11, 29)):
            response = self.patch_member(
                self.admin, birth_date='2008-11-30', first_name='Changed'
            )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), AGE_BODY)
        self.assertEqual(self.snapshot(), before)
