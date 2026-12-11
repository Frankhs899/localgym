"""Write-validation tests for the memberships API (issue #6, T2: S2, S3, S4, S5, S6).

Every rule is exercised through /api/memberships/; ORM reads only verify the
row that was stored after a request.
"""

from unittest.mock import patch

from django.db import IntegrityError
from django.utils import timezone

from apps.memberships.models import Membership
from apps.memberships.serializers import MembershipSerializer
from apps.memberships.tests._shared import (
    DUPLICATE_NAME_BODY,
    MEMBERSHIPS_URL,
    MembershipApiTestCase,
    plan_payload,
)

BLANK_NAME_BODY = {'name': ['Este campo no puede estar en blanco.']}
REQUIRED_NAME_BODY = {'name': ['Este campo es requerido.']}
DURATION_MIN_BODY = {'duration_days': ['Asegúrese de que este valor es mayor o igual a 1.']}
DURATION_MAX_BODY = {'duration_days': ['Asegúrese de que este valor es menor o igual a 365.']}
PRICE_NEGATIVE_BODY = {'price_cop': ['Asegúrese de que este valor es mayor o igual a 0.']}
PRICE_NOT_AN_INTEGER_BODY = {'price_cop': ['Introduzca un número entero válido.']}
PRICE_TOO_LONG_BODY = {'price_cop': ['Cadena demasiado larga.']}
DESCRIPTION_MAX_BODY = {
    'description': ['Asegúrese de que este campo no tenga más de 500 caracteres.']
}
ENGLISH_VALIDATION_WORDS = ('biginteger', 'valid', 'required')


class PriceScalarTests(MembershipApiTestCase):
    """S2: a COP price is a whole number and every refusal is in Spanish."""

    def assert_no_english(self, response):
        rendered = response.content.decode().lower()
        for word in ENGLISH_VALIDATION_WORDS:
            with self.subTest(word=word):
                self.assertNotIn(word, rendered)

    def test_a_non_integer_price_is_rejected_in_spanish_and_persists_nothing(self):
        """A decimal, a boolean and a non-numeric string are not a COP amount."""
        count = Membership.objects.count()
        cases = (
            (1000.5, PRICE_NOT_AN_INTEGER_BODY),
            (True, PRICE_NOT_AN_INTEGER_BODY),
            ('ochenta', PRICE_NOT_AN_INTEGER_BODY),
            ('9' * 1001, PRICE_TOO_LONG_BODY),
        )
        for price, expected in cases:
            with self.subTest(price=price):
                response = self.post_plan(self.admin, name='Prueba', price_cop=price)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), expected)
                self.assert_no_english(response)
                self.assertEqual(Membership.objects.count(), count)


class CreateTests(MembershipApiTestCase):
    """S2/S3/S6: the admin creates a plan and the model normalizes it."""

    def test_admin_creates_a_normalized_plan_and_the_actor_is_recorded(self):
        response = self.post_plan(
            self.admin, name='  plan   vip ', duration_days=90, price_cop=0,
            description='Acceso a sala y clases',
        )
        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertEqual(body['name'], 'Plan Vip')
        self.assertEqual(body['duration_days'], 90)
        self.assertEqual(body['price_cop'], 0)
        self.assertEqual(body['description'], 'Acceso a sala y clases')
        self.assertTrue(body['is_enabled'])
        self.assertEqual(body['created_by'], self.admin.pk)
        self.assertEqual(body['updated_by'], self.admin.pk)
        stored = Membership.objects.get(pk=body['id'])
        self.assertEqual(stored.name, 'Plan Vip')
        self.assertEqual(stored.created_by, self.admin)
        self.assertEqual(Membership.objects.count(), 2)

    def test_price_zero_is_accepted(self):
        response = self.post_plan(self.admin, name='Prueba', price_cop=0)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()['price_cop'], 0)
        self.assertEqual(Membership.objects.get(pk=response.json()['id']).price_cop, 0)

    def test_negative_price_is_rejected_in_spanish_and_persists_nothing(self):
        count = Membership.objects.count()
        response = self.post_plan(self.admin, name='Prueba', price_cop=-1)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), PRICE_NEGATIVE_BODY)
        self.assertEqual(Membership.objects.count(), count)

    def test_duration_out_of_range_is_rejected_in_spanish_and_persists_nothing(self):
        count = Membership.objects.count()
        cases = ((0, DURATION_MIN_BODY), (366, DURATION_MAX_BODY))
        for days, expected in cases:
            with self.subTest(days=days):
                response = self.post_plan(self.admin, name=f'Plan {days}', duration_days=days)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), expected)
                self.assertEqual(Membership.objects.count(), count)

    def test_description_over_500_characters_is_rejected_in_spanish(self):
        count = Membership.objects.count()
        accepted = self.post_plan(self.admin, name='Prueba', description='a' * 500)
        self.assertEqual(accepted.status_code, 201)
        rejected = self.post_plan(self.admin, name='Otro', description='a' * 501)
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(rejected.json(), DESCRIPTION_MAX_BODY)
        self.assertEqual(Membership.objects.count(), count + 1)

    def test_duplicate_name_is_rejected_in_spanish_even_as_a_case_and_spacing_variant(self):
        count = Membership.objects.count()
        for raw in ('mensual', '  mensual ', '  MENSUAL  ', 'MENSUAL'):
            with self.subTest(raw=raw):
                response = self.post_plan(self.admin, name=raw)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), DUPLICATE_NAME_BODY)
                self.assertEqual(Membership.objects.count(), count)
                self.assertEqual(Membership.objects.get(pk=self.plan.pk).name, 'Mensual')

    def test_absent_or_blank_name_is_rejected_in_spanish_and_persists_nothing(self):
        """S2: the name is required, and an absent or blank one is not a plan."""
        count = Membership.objects.count()
        absent = plan_payload()
        absent.pop('name')
        cases = (
            (absent, REQUIRED_NAME_BODY),
            (plan_payload(name=''), BLANK_NAME_BODY),
            (plan_payload(name='   '), BLANK_NAME_BODY),
        )
        self.login(self.admin)
        for payload, expected in cases:
            with self.subTest(payload=payload):
                response = self.client.post(
                    MEMBERSHIPS_URL, payload, content_type='application/json'
                )
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json(), expected)
                self.assertEqual(Membership.objects.count(), count)

    def test_forged_audit_fields_on_create_are_ignored(self):
        """S2/S6: the row's id and actor come from the server, never the body."""
        count = Membership.objects.count()
        forged = {
            'id': 999999,
            'created_by': self.reception.pk,
            'updated_by': self.reception.pk,
            'created_at': '2000-01-01T00:00:00Z',
            'updated_at': '2000-01-01T00:00:00Z',
        }
        self.login(self.admin)
        response = self.client.post(
            MEMBERSHIPS_URL, plan_payload(name='Trimestral', **forged),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertNotEqual(body['id'], 999999)
        stored = Membership.objects.get(pk=body['id'])
        self.assertEqual(Membership.objects.count(), count + 1)
        self.assertFalse(Membership.objects.filter(pk=999999).exists())
        self.assertEqual(stored.created_by, self.admin)
        self.assertEqual(stored.updated_by, self.admin)
        self.assertEqual(stored.created_at.year, timezone.now().year)
        self.assertEqual(stored.updated_at.year, timezone.now().year)

    def test_a_duplicate_that_slips_past_the_serializer_check_is_still_a_spanish_400(self):
        """S3: the database unique index is the net, not only the serializer."""
        count = Membership.objects.count()
        with patch.object(MembershipSerializer, 'validate', lambda self, attrs: attrs):
            response = self.post_plan(self.admin, name='  mensual ')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), DUPLICATE_NAME_BODY)
        self.assertEqual(Membership.objects.count(), count)


class IntegrityMappingTests(MembershipApiTestCase):
    """S3: only a real collision on the name is reported as a duplicate name."""

    def test_another_integrity_failure_is_not_reported_as_a_duplicate_name(self):
        """A constraint failure that is not the name must surface as itself."""
        count = Membership.objects.count()
        failure = IntegrityError(
            'NOT NULL constraint failed: memberships_membership.price_cop'
        )
        with patch.object(Membership, 'save', side_effect=failure):
            with self.assertRaises(IntegrityError) as raised:
                self.post_plan(self.admin, name='Trimestral')
        self.assertIsInstance(raised.exception, IntegrityError)
        self.assertIn('NOT NULL', str(raised.exception))
        self.assertEqual(Membership.objects.count(), count)


class EditTests(MembershipApiTestCase):
    """S5/S6: every field is editable at any time, status included."""

    def test_admin_edits_every_editable_field(self):
        response = self.patch_plan(
            self.admin,
            name='  trimestral  vip ',
            duration_days=365,
            price_cop=2100000000,
            description='Acceso total\nmás clases',
            is_enabled=True,
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body['name'], 'Trimestral Vip')
        self.assertEqual(body['duration_days'], 365)
        self.assertEqual(body['price_cop'], 2100000000)
        self.assertEqual(body['description'], 'Acceso total\nmás clases')
        self.assertTrue(body['is_enabled'])
        self.assertEqual(body['updated_by'], self.admin.pk)
        stored = Membership.objects.get(pk=self.plan.pk)
        self.assertEqual(stored.name, 'Trimestral Vip')
        self.assertEqual(stored.price_cop, 2100000000)
        self.assertEqual(stored.updated_by, self.admin)

    def test_status_can_be_changed_while_the_plan_is_disabled(self):
        disabled = self.patch_plan(self.admin, is_enabled=False)
        self.assertEqual(disabled.status_code, 200)
        self.assertFalse(disabled.json()['is_enabled'])
        reenabled = self.patch_plan(self.admin, is_enabled=True)
        self.assertEqual(reenabled.status_code, 200)
        self.assertTrue(reenabled.json()['is_enabled'])
        self.assertTrue(Membership.objects.get(pk=self.plan.pk).is_enabled)
        disabled_again = self.patch_plan(self.admin, is_enabled=False)
        self.assertEqual(disabled_again.status_code, 200)
        self.assertFalse(Membership.objects.get(pk=self.plan.pk).is_enabled)

    def test_disabling_is_a_plain_flag_write_with_no_side_effects(self):
        """S4: no member or assignment is touched by disabling a plan."""
        other = self.create_plan(name='Trimestral', duration_days=90, price_cop=200000)
        count = Membership.objects.count()
        other_before = {
            'name': other.name,
            'duration_days': other.duration_days,
            'price_cop': other.price_cop,
            'is_enabled': other.is_enabled,
        }
        response = self.patch_plan(self.admin, is_enabled=False)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Membership.objects.count(), count)
        stored = Membership.objects.get(pk=self.plan.pk)
        self.assertFalse(stored.is_enabled)
        self.assertEqual(stored.name, 'Mensual')
        self.assertEqual(stored.duration_days, 30)
        other.refresh_from_db()
        self.assertEqual(
            {
                'name': other.name,
                'duration_days': other.duration_days,
                'price_cop': other.price_cop,
                'is_enabled': other.is_enabled,
            },
            other_before,
        )

    def test_rename_to_an_existing_normalized_name_is_rejected_in_spanish(self):
        self.create_plan(name='Trimestral', duration_days=90, price_cop=200000)
        before = self.snapshot()
        count = Membership.objects.count()
        response = self.patch_plan(self.admin, name='  trimestral ')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), DUPLICATE_NAME_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)

    def test_rename_to_its_own_name_in_another_case_is_accepted(self):
        response = self.patch_plan(self.admin, name='  mensual ')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['name'], 'Mensual')
        self.assertEqual(Membership.objects.get(pk=self.plan.pk).name, 'Mensual')

    def test_forged_audit_fields_on_edit_are_ignored(self):
        """S6: an edit rewrites the fields it was asked to, never the audit trail."""
        before = self.snapshot()
        forged = {
            'id': 999999,
            'created_by': self.reception.pk,
            'updated_by': self.reception.pk,
            'created_at': '2000-01-01T00:00:00Z',
            'updated_at': '2000-01-01T00:00:00Z',
        }
        self.login(self.admin)
        response = self.client.patch(
            f'{MEMBERSHIPS_URL}{self.plan.pk}/', {'price_cop': 1, **forged},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['id'], self.plan.pk)
        after = self.snapshot()
        self.assertEqual(after['price_cop'], 1)
        self.assertEqual(after['created_at'], before['created_at'])
        self.assertEqual(after['created_by_id'], before['created_by_id'])
        self.assertNotEqual(after['created_by_id'], self.reception.pk)
        self.assertEqual(after['updated_by_id'], self.admin.pk)
        self.assertEqual(after['name'], before['name'])
        self.assertFalse(Membership.objects.filter(pk=999999).exists())

    def test_editing_an_unknown_plan_answers_the_same_404(self):
        self.login(self.admin)
        response = self.client.patch(
            f'{MEMBERSHIPS_URL}999999/', {'is_enabled': False},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 404)
