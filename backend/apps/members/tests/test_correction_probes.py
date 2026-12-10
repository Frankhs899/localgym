"""Spec-derived regression probes for the members deactivation/document fix."""
import hashlib
import json
from datetime import date
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from apps.members.models import Member, is_adult
from apps.members.tests._shared import MEMBERS_URL, payload


class CorrectionRegressionProbes(TestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_superuser(
            username='owner', email='', password='x', first_name='Owner',
            last_name='Admin', phone='3000000000', role='admin')
        self.reception = get_user_model().objects.create_user(
            username='front', password='x', first_name='Front', last_name='Desk',
            phone='3000000001', role='recepcion')
        self.member = Member.objects.create(
            first_name='Ana', last_name='Perez', document_type='CC',
            document_number='12345', phone='3001234567', email='',
            birth_date=date(1990, 5, 4), emergency_contact_first_name='Luis',
            emergency_contact_last_name='Perez', emergency_contact_phone='3009876543',
            emergency_contact_relationship='Hermano')

    def snapshot(self):
        m = Member.objects.get(pk=self.member.pk)
        return hashlib.sha256(json.dumps(
            [m.document_type, m.document_number, m.phone, m.is_active,
             m.updated_by_id, str(m.updated_at)], sort_keys=True).encode()).hexdigest()

    def send(self, actor, method, data):
        self.client.force_login(actor)
        target = MEMBERS_URL if method == 'post' else f'{MEMBERS_URL}{self.member.pk}/'
        return getattr(self.client, method)(
            target, json.dumps(data), content_type='application/json')

    def admin_form(self, member, **overrides):
        data = dict(
            first_name=member.first_name, last_name=member.last_name,
            document_type=member.document_type, document_number=member.document_number,
            phone=member.phone, email=member.email,
            birth_date=member.birth_date.isoformat(),
            emergency_contact_first_name=member.emergency_contact_first_name,
            emergency_contact_last_name=member.emergency_contact_last_name,
            emergency_contact_phone=member.emergency_contact_phone,
            emergency_contact_relationship=member.emergency_contact_relationship,
            is_active='on')
        data.update(overrides)
        return data

    def test_s25_admin_action_routes_through_model_with_actor(self):
        original, calls = Member.deactivate, []
        def spy(instance, actor):
            calls.append((instance.pk, actor))
            return original(instance, actor)
        self.client.force_login(self.admin)
        with patch.object(Member, 'deactivate', spy):
            response = self.client.post(
                reverse('admin:members_member_changelist'),
                {'action': 'deactivate_members',
                 '_selected_action': [str(self.member.pk)], 'index': '0'}, follow=True)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(calls, [(self.member.pk, self.admin)])
        stored = Member.objects.get(pk=self.member.pk)
        self.assertFalse(stored.is_active)
        self.assertEqual(stored.updated_by_id, self.admin.pk)

    def test_s25_admin_form_save_cannot_flip_state(self):
        inactive = Member.objects.create(
            first_name='B', last_name='C', document_type='CC', document_number='77777',
            phone='3005551234', email='', birth_date=date(1990, 5, 4),
            emergency_contact_first_name='L', emergency_contact_last_name='P',
            emergency_contact_phone='3009876543', emergency_contact_relationship='H',
            is_active=False)
        self.client.force_login(self.admin)
        response = self.client.post(
            reverse('admin:members_member_change', args=[inactive.pk]),
            self.admin_form(inactive, is_active='on'))
        self.assertEqual(response.status_code, 302)
        self.assertFalse(Member.objects.get(pk=inactive.pk).is_active)

    def test_s25_create_rejects_is_active_in_both_values(self):
        before = Member.objects.count()
        for value in (False, True):
            response = self.send(self.reception, 'post', payload(
                document_number='99888', is_active=value))
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.json(), {
                'is_active': ['No se puede establecer el estado al crear un socio.']})
        self.assertEqual(Member.objects.count(), before)

    def test_s25_admin_rejects_baddoc_for_cc(self):
        before = self.snapshot()
        self.client.force_login(self.admin)
        response = self.client.post(
            reverse('admin:members_member_change', args=[self.member.pk]),
            self.admin_form(self.member, document_number='BADDOC'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(
            response, 'El número de documento CC debe tener entre 5 y 10 dígitos.')
        self.assertEqual(self.snapshot(), before)

    def test_s14_s23_type_only_patch_is_field_403_and_row_unchanged(self):
        before = self.snapshot()
        response = self.send(self.reception, 'patch', {'document_type': 'CE'})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json(), {
            'document_type': ['Solo un administrador puede cambiar el tipo de documento.']})
        self.assertEqual(self.snapshot(), before)

    def test_s23_unchanged_document_pair_still_succeeds(self):
        response = self.send(self.reception, 'patch', {
            'document_type': 'CC', 'document_number': ' 12.345 ', 'first_name': 'Cambio'})
        self.assertEqual(response.status_code, 200)
        stored = Member.objects.get(pk=self.member.pk)
        self.assertEqual((stored.first_name, stored.document_number), ('Cambio', '12345'))

    def test_s18_leap_day_birth_date_is_adult_from_march_1(self):
        with patch('apps.members.models.timezone.localdate', return_value=date(2022, 2, 28)):
            self.assertFalse(is_adult(date(2004, 2, 29)))
            early = self.send(self.admin, 'post', payload(
                document_number='99888', birth_date='2004-02-29'))
        with patch('apps.members.models.timezone.localdate', return_value=date(2022, 3, 1)):
            self.assertTrue(is_adult(date(2004, 2, 29)))
            late = self.send(self.admin, 'post', payload(
                document_number='77777', birth_date='2004-02-29'))
        self.assertEqual(early.status_code, 400)
        self.assertEqual(
            early.json(), {'birth_date': ['El socio debe tener al menos 18 años.']})
        self.assertEqual(late.status_code, 201)

    def test_s18_leap_day_cutoff_is_clamped_to_february_28(self):
        with patch('apps.members.models.timezone.localdate', return_value=date(2024, 2, 29)):
            self.assertTrue(is_adult(date(2006, 2, 28)))
            self.assertFalse(is_adult(date(2006, 3, 1)))
            accepted = self.send(self.admin, 'post', payload(
                document_number='99888', birth_date='2006-02-28'))
            rejected = self.send(self.admin, 'post', payload(
                document_number='77777', birth_date='2006-03-01'))
        self.assertEqual(accepted.status_code, 201)
        self.assertEqual(rejected.status_code, 400)
