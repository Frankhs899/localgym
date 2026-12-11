"""Shared HTTP fixtures for the memberships API test modules.

The HTTP modules (test_permissions.py, test_serializers.py and
test_listing.py) exercise the same public endpoint. This module holds only the
common payload, actors and base class; every assertion stays in the test that
owns the rule.
"""

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.memberships.models import Membership

MEMBERSHIPS_URL = '/api/memberships/'
NOT_FOUND_BODY = {'detail': 'No encontrado.'}
DUPLICATE_NAME_BODY = {'name': ['Ya existe una membresía con este nombre.']}


def plan_payload(**overrides):
    """A valid create body; overrides isolate one rule at a time."""
    data = {
        'name': 'Mensual',
        'duration_days': 30,
        'price_cop': 80000,
        'description': '',
    }
    data.update(overrides)
    return data


def staff_user(role, username):
    return get_user_model().objects.create_user(
        username=username,
        password='irrelevant',
        first_name='Staff',
        last_name=username,
        phone='3000000000',
        role=role,
    )


class MembershipApiTestCase(TestCase):
    def setUp(self):
        self.admin = staff_user('admin', 'owner')
        self.reception = staff_user('recepcion', 'front-desk')
        self.professor = staff_user('profesor', 'teacher')
        self.plan = self.create_plan()

    def create_plan(self, **overrides):
        fields = {'name': 'Mensual', 'duration_days': 30, 'price_cop': 80000}
        fields.update(overrides)
        return Membership.objects.create(**fields)

    def login(self, actor):
        self.client.force_login(actor)

    def post_plan(self, actor, **overrides):
        self.login(actor)
        return self.client.post(
            MEMBERSHIPS_URL, plan_payload(**overrides), content_type='application/json'
        )

    def patch_plan(self, actor, plan_id=None, **changes):
        self.login(actor)
        target = self.plan.pk if plan_id is None else plan_id
        return self.client.patch(
            f'{MEMBERSHIPS_URL}{target}/', changes, content_type='application/json'
        )

    def delete_plan(self, actor, plan_id=None):
        self.login(actor)
        target = self.plan.pk if plan_id is None else plan_id
        return self.client.delete(f'{MEMBERSHIPS_URL}{target}/')

    def snapshot(self):
        self.plan.refresh_from_db()
        return {
            'name': self.plan.name,
            'duration_days': self.plan.duration_days,
            'price_cop': self.plan.price_cop,
            'description': self.plan.description,
            'is_enabled': self.plan.is_enabled,
            'created_by_id': self.plan.created_by_id,
            'updated_by_id': self.plan.updated_by_id,
            'created_at': self.plan.created_at,
            'updated_at': self.plan.updated_at,
        }
