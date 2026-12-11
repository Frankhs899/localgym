"""Model-level tests for the membership plan catalog (issue #6, T1, S2-S3).

Only the catalog model is covered here: name normalization, the uniqueness of
the normalized name backed by the database, the field limits, the enabled
default and the audit fields. The API contract, its roles and the delete
restriction belong to later tasks of the same slice.
"""

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import SimpleTestCase, TestCase

from apps.memberships.models import Membership, normalize_plan_name


def create_plan(**overrides):
    """Persist a valid plan; overrides exercise one rule at a time."""
    fields = {
        'name': 'Mensual',
        'duration_days': 30,
        'price_cop': 80000,
    }
    fields.update(overrides)
    return Membership.objects.create(**fields)


class PlanNameNormalizationTests(SimpleTestCase):
    """S3: trim, collapse internal spaces and strict capital case."""

    def test_trims_leading_and_trailing_whitespace(self):
        self.assertEqual(normalize_plan_name('  mensual  '), 'Mensual')

    def test_collapses_internal_runs_of_spaces(self):
        self.assertEqual(normalize_plan_name('plan   de    treinta   días'), 'Plan De Treinta Días')

    def test_capitalizes_each_word_and_lowercases_the_rest(self):
        self.assertEqual(normalize_plan_name('vip MENSUAL'), 'Vip Mensual')

    def test_upper_case_acronym_is_stored_in_capital_case(self):
        self.assertEqual(normalize_plan_name('VIP'), 'Vip')

    def test_keeps_a_single_word_name(self):
        self.assertEqual(normalize_plan_name('mensual'), 'Mensual')


class PlanNameStorageTests(TestCase):
    """S3: the normalized value is what the table stores and compares."""

    def test_name_is_normalized_when_saved(self):
        plan = create_plan(name='  vip   mensual ')
        plan.refresh_from_db()
        self.assertEqual(plan.name, 'Vip Mensual')

    def test_duplicate_normalized_name_is_rejected_by_the_database(self):
        create_plan(name='Mensual')
        with transaction.atomic():
            with self.assertRaises(IntegrityError):
                create_plan(name='  mensual ')
        self.assertEqual(Membership.objects.count(), 1)


class PlanDurationTests(TestCase):
    """S2: duration_days is a positive integer from 1 to 365."""

    def test_duration_days_accepts_the_boundaries(self):
        for days in (1, 365):
            plan = create_plan(name=f'Plan {days}', duration_days=days)
            self.assertEqual(Membership.objects.get(pk=plan.pk).duration_days, days)

    def test_duration_days_rejects_zero_and_above_the_maximum(self):
        for days in (0, 366):
            plan = Membership(name='Mensual', duration_days=days, price_cop=0)
            with self.assertRaises(ValidationError) as caught:
                plan.full_clean()
            self.assertIn('duration_days', caught.exception.message_dict)


class PlanPriceTests(TestCase):
    """S2: COP without decimals, zero allowed, negatives never."""

    def test_zero_price_is_accepted(self):
        plan = create_plan(price_cop=0)
        self.assertEqual(Membership.objects.get(pk=plan.pk).price_cop, 0)

    def test_negative_price_is_rejected(self):
        plan = Membership(name='Mensual', duration_days=30, price_cop=-1)
        with self.assertRaises(ValidationError) as caught:
            plan.full_clean()
        self.assertIn('price_cop', caught.exception.message_dict)


class PlanDescriptionTests(TestCase):
    """S2: optional description, multiline, up to 500 characters."""

    def test_description_defaults_to_empty(self):
        plan = create_plan()
        self.assertEqual(Membership.objects.get(pk=plan.pk).description, '')

    def test_description_accepts_500_characters(self):
        plan = create_plan(description='a' * 500)
        self.assertEqual(len(Membership.objects.get(pk=plan.pk).description), 500)

    def test_description_rejects_501_characters(self):
        plan = Membership(
            name='Mensual',
            duration_days=30,
            price_cop=0,
            description='a' * 501,
        )
        with self.assertRaises(ValidationError) as caught:
            plan.full_clean()
        self.assertIn('description', caught.exception.message_dict)


class PlanEnabledTests(TestCase):
    """S9: the plan is habilitada/deshabilitada and enabled by default."""

    def test_is_enabled_defaults_to_true(self):
        plan = create_plan()
        self.assertTrue(Membership.objects.get(pk=plan.pk).is_enabled)


class PlanAuditTests(TestCase):
    """S2: the audit fields of AuditableModel."""

    def setUp(self):
        self.actor = get_user_model().objects.create_user(
            username='owner',
            password='irrelevant',
            first_name='Due',
            last_name='ño',
            phone='3000000000',
            role='admin',
        )

    def test_audit_fields_are_nullable_for_system_records(self):
        plan = create_plan()
        stored = Membership.objects.get(pk=plan.pk)
        self.assertIsNone(stored.created_by)
        self.assertIsNone(stored.updated_by)

    def test_audit_fields_record_actor_and_timestamps(self):
        plan = create_plan(created_by=self.actor, updated_by=self.actor)
        stored = Membership.objects.get(pk=plan.pk)
        self.assertEqual(stored.created_by_id, self.actor.pk)
        self.assertEqual(stored.updated_by_id, self.actor.pk)
        self.assertIsNotNone(stored.created_at)
        self.assertIsNotNone(stored.updated_at)


class PlanAdminTests(SimpleTestCase):
    """The catalog is registered in the Django admin."""

    def test_model_is_registered_in_the_admin_site(self):
        self.assertIn(Membership, admin.site._registry)
