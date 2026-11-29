"""Django admin write-path tests for members (S8, S16, S19, S25/S32).

The admin is a second entry point: a plain save must not flip ``is_active``,
it must reject values the API rejects, and deactivation must go through the
explicit action that calls ``Member.deactivate(request.user)``.
"""

from datetime import date

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from apps.members.models import Member


def valid_member(**overrides):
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


def admin_change_data(member, **overrides):
    """All editable form fields, as the admin change view expects them."""
    data = {
        'first_name': member.first_name,
        'last_name': member.last_name,
        'document_type': member.document_type,
        'document_number': member.document_number,
        'phone': member.phone,
        'email': member.email,
        'birth_date': member.birth_date.isoformat(),
        'emergency_contact_first_name': member.emergency_contact_first_name,
        'emergency_contact_last_name': member.emergency_contact_last_name,
        'emergency_contact_phone': member.emergency_contact_phone,
        'emergency_contact_relationship': member.emergency_contact_relationship,
        'is_active': 'on',
    }
    data.update(overrides)
    return data


class MemberAdminWriteTests(TestCase):
    def setUp(self):
        self.actor = get_user_model().objects.create_superuser(
            username='owner',
            email='',
            password='irrelevant',
            first_name='Owner',
            last_name='Admin',
            phone='3000000000',
        )
        self.member = valid_member()
        self.client.force_login(self.actor)

    def test_plain_admin_save_cannot_flip_is_active(self):
        url = reverse('admin:members_member_change', args=[self.member.pk])
        response = self.client.post(url, admin_change_data(self.member, is_active=''))
        self.assertEqual(response.status_code, 302)
        stored = Member.objects.get(pk=self.member.pk)
        self.assertTrue(stored.is_active)

    def test_admin_rejects_a_document_number_the_api_rejects(self):
        url = reverse('admin:members_member_change', args=[self.member.pk])
        response = self.client.post(url, admin_change_data(self.member, document_number='BADDOC'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(
            response, 'CC document numbers must be 5 to 10 digits.'
        )
        stored = Member.objects.get(pk=self.member.pk)
        self.assertEqual(stored.document_number, '12345')

    def test_deactivation_action_records_the_actor(self):
        url = reverse('admin:members_member_changelist')
        response = self.client.post(
            url,
            {
                'action': 'deactivate_members',
                '_selected_action': [str(self.member.pk)],
                'index': '0',
            },
            follow=True,
        )
        self.assertEqual(response.status_code, 200)
        stored = Member.objects.get(pk=self.member.pk)
        self.assertFalse(stored.is_active)
        self.assertEqual(stored.updated_by_id, self.actor.pk)
