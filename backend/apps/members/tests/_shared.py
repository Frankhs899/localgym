"""Shared HTTP fixtures for the members API test modules.

The HTTP test modules (test_serializers.py, test_permissions.py and
test_correction_probes.py) exercise the same public endpoint. This module holds
only the common payload, actors and base class; every assertion stays in the
test that owns the rule.
"""

from datetime import date

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.members.models import Member

MEMBERS_URL = '/api/members/'
DOCUMENT_FORBIDDEN_BODY = {
    'document_number': ['Only an admin may change the document number.'],
}
DOCUMENT_TYPE_FORBIDDEN_BODY = {
    'document_type': ['Only an admin may change the document type.'],
}
CREATE_IS_ACTIVE_BODY = {
    'is_active': ['is_active cannot be set when creating a member.'],
}
DOCUMENT_DUPLICATE_BODY = {
    'document_number': ['A member with this document type and number already exists.'],
}
CC_FORMAT_BODY = {'document_number': ['CC document numbers must be 5 to 10 digits.']}
CE_FORMAT_BODY = {
    'document_number': ['CE document numbers must be at most 20 alphanumeric characters.'],
}
PHONE_FORMAT_BODY = {'phone': ['Phone must have 10 digits and start with 3.']}
EMAIL_DUPLICATE_BODY = {'email': ['A member with this email already exists.']}
AGE_BODY = {'birth_date': ['Member must be at least 18 years old.']}
PHONE_WARNING = 'Another member already uses this phone number.'
NOT_FOUND_BODY = {'detail': 'No encontrado.'}


def payload(**overrides):
    """A valid alta body; overrides isolate one rule at a time."""
    data = {
        'first_name': 'Ana',
        'last_name': 'Pérez',
        'document_type': 'CC',
        'document_number': '1.234-5',
        'phone': '+57 300 123 4567',
        'email': '',
        'birth_date': '1990-05-04',
        'emergency_contact_first_name': 'Luis',
        'emergency_contact_last_name': 'Pérez',
        'emergency_contact_phone': '3009876543',
        'emergency_contact_relationship': 'Hermano',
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


class MemberApiTestCase(TestCase):
    def setUp(self):
        self.admin = staff_user('admin', 'owner')
        self.reception = staff_user('recepcion', 'front-desk')
        self.professor = staff_user('profesor', 'teacher')
        self.member = Member.objects.create(
            first_name='Ana',
            last_name='Pérez',
            document_type='CC',
            document_number='12345',
            phone='3001234567',
            email='ana@example.com',
            birth_date=date(1990, 5, 4),
            emergency_contact_first_name='Luis',
            emergency_contact_last_name='Pérez',
            emergency_contact_phone='3009876543',
            emergency_contact_relationship='Hermano',
        )

    def login(self, actor):
        self.client.force_login(actor)

    def post_member(self, actor, **overrides):
        self.login(actor)
        return self.client.post(MEMBERS_URL, payload(**overrides), content_type='application/json')

    def patch_member(self, actor, member_id=None, **changes):
        self.login(actor)
        target = self.member.pk if member_id is None else member_id
        return self.client.patch(
            f'{MEMBERS_URL}{target}/', changes, content_type='application/json'
        )

    def snapshot(self):
        self.member.refresh_from_db()
        return {
            'first_name': self.member.first_name,
            'document_type': self.member.document_type,
            'document_number': self.member.document_number,
            'phone': self.member.phone,
            'email': self.member.email,
            'birth_date': self.member.birth_date,
            'emergency_contact_relationship': self.member.emergency_contact_relationship,
            'is_active': self.member.is_active,
            'created_by_id': self.member.created_by_id,
            'updated_by_id': self.member.updated_by_id,
            'created_at': self.member.created_at,
            'updated_at': self.member.updated_at,
        }
