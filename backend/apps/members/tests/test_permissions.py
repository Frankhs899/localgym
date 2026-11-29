"""Role and deactivation API tests for members (issue #5, T5/T7).

Specs: S4, S7, S12, S14, S15, S22-S26, S32. Every rule is exercised through
/api/members/; ORM reads only verify the stored row after a request.
"""

from apps.members.models import Member
from apps.members.tests._shared import (
    CREATE_IS_ACTIVE_BODY,
    DOCUMENT_DUPLICATE_BODY,
    DOCUMENT_FORBIDDEN_BODY,
    DOCUMENT_TYPE_FORBIDDEN_BODY,
    MEMBERS_URL,
    NOT_FOUND_BODY,
    MemberApiTestCase,
    payload,
)


class PermissionTests(MemberApiTestCase):
    def test_professor_reads_but_every_write_is_indistinguishable_from_404(self):
        self.login(self.professor)
        list_response = self.client.get(MEMBERS_URL)
        detail_response = self.client.get(f'{MEMBERS_URL}{self.member.pk}/')
        missing_response = self.client.get(f'{MEMBERS_URL}999999/')
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(detail_response.status_code, 200)
        self.assertEqual(missing_response.status_code, 404)
        self.assertEqual(missing_response.json(), NOT_FOUND_BODY)
        before = self.snapshot()
        count = Member.objects.count()
        self.login(self.professor)
        created = self.client.post(MEMBERS_URL, payload(), content_type='application/json')
        edited = self.client.patch(
            f'{MEMBERS_URL}{self.member.pk}/', {'first_name': 'Other'},
            content_type='application/json',
        )
        replaced = self.client.put(
            f'{MEMBERS_URL}{self.member.pk}/', payload(), content_type='application/json'
        )
        removed = self.client.delete(f'{MEMBERS_URL}{self.member.pk}/')
        for response in (created, edited, replaced, removed):
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json(), missing_response.json())
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Member.objects.count(), count)

    def test_anonymous_requests_get_the_same_404(self):
        missing_response = self.client.get(f'{MEMBERS_URL}999999/')
        self.assertEqual(missing_response.status_code, 404)
        self.assertEqual(missing_response.json(), NOT_FOUND_BODY)
        before = self.snapshot()
        count = Member.objects.count()
        read = self.client.get(MEMBERS_URL)
        created = self.client.post(MEMBERS_URL, payload(), content_type='application/json')
        self.assertEqual(read.status_code, 404)
        self.assertEqual(read.json(), missing_response.json())
        self.assertEqual(created.status_code, 404)
        self.assertEqual(created.json(), missing_response.json())
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Member.objects.count(), count)

    def test_reception_and_admin_can_create_and_edit(self):
        reception_created = self.post_member(self.reception, document_number='99888')
        self.assertEqual(reception_created.status_code, 201)
        reception_row = Member.objects.get(pk=reception_created.json()['id'])
        self.assertEqual(reception_row.first_name, 'Ana')
        self.assertEqual(reception_row.document_number, '99888')
        self.assertEqual(reception_row.phone, '3001234567')
        self.assertTrue(reception_row.is_active)
        self.assertEqual(reception_row.created_by, self.reception)
        self.assertEqual(reception_row.updated_by, self.reception)
        admin_created = self.post_member(self.admin, document_number='77777')
        self.assertEqual(admin_created.status_code, 201)
        admin_row = Member.objects.get(pk=admin_created.json()['id'])
        self.assertEqual(admin_row.first_name, 'Ana')
        self.assertEqual(admin_row.document_number, '77777')
        self.assertEqual(admin_row.phone, '3001234567')
        self.assertTrue(admin_row.is_active)
        self.assertEqual(admin_row.created_by, self.admin)
        self.assertEqual(admin_row.updated_by, self.admin)
        reception_edit = self.patch_member(self.reception, first_name='Recepción')
        self.assertEqual(reception_edit.status_code, 200)
        self.member.refresh_from_db()
        self.assertEqual(self.member.first_name, 'Recepción')
        self.assertEqual(self.member.updated_by, self.reception)
        admin_edit = self.patch_member(self.admin, first_name='Administración')
        self.assertEqual(admin_edit.status_code, 200)
        self.member.refresh_from_db()
        self.assertEqual(self.member.first_name, 'Administración')
        self.assertEqual(self.member.updated_by, self.admin)


class DocumentEditTests(MemberApiTestCase):
    def test_reception_document_change_is_a_403_field_error_and_changes_nothing(self):
        before = self.snapshot()
        count = Member.objects.count()
        response = self.patch_member(self.reception, document_number='99.888')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json(), DOCUMENT_FORBIDDEN_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Member.objects.count(), count)

    def test_reception_can_resend_the_same_document_number(self):
        response = self.patch_member(
            self.reception, first_name='Ana María', document_number='12.345'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['document_number'], '12345')
        self.member.refresh_from_db()
        self.assertEqual(self.member.first_name, 'Ana María')
        self.assertEqual(self.member.document_number, '12345')

    def test_reception_cannot_change_document_identity_by_type_only(self):
        before = self.snapshot()
        count = Member.objects.count()
        response = self.patch_member(self.reception, document_type='CE')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json(), DOCUMENT_TYPE_FORBIDDEN_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Member.objects.count(), count)

    def test_reception_can_resend_the_same_document_type(self):
        response = self.patch_member(
            self.reception, first_name='Ana María', document_type='CC'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['document_type'], 'CC')
        self.member.refresh_from_db()
        self.assertEqual(self.member.first_name, 'Ana María')
        self.assertEqual(self.member.document_type, 'CC')

    def test_admin_can_change_the_document_type(self):
        response = self.patch_member(self.admin, document_type='CE')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['document_type'], 'CE')
        self.member.refresh_from_db()
        self.assertEqual(self.member.document_type, 'CE')
        self.assertEqual(self.member.document_number, '12345')
        self.assertEqual(self.member.updated_by, self.admin)

    def test_admin_can_change_the_document_number(self):
        response = self.patch_member(self.admin, document_number=' 99-888 ')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['document_number'], '99888')
        self.member.refresh_from_db()
        self.assertEqual(self.member.document_number, '99888')
        self.assertEqual(self.member.updated_by, self.admin)

    def test_rejected_edit_with_duplicate_document_changes_nothing(self):
        other = self.post_member(self.admin, document_number='99888')
        self.assertEqual(other.status_code, 201)
        before = self.snapshot()
        count = Member.objects.count()
        response = self.patch_member(self.admin, document_number='99.888')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), DOCUMENT_DUPLICATE_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Member.objects.count(), count)


class DeactivationTests(MemberApiTestCase):
    def test_create_cannot_bypass_deactivate_with_is_active_false(self):
        before = self.snapshot()
        count = Member.objects.count()
        response = self.post_member(
            self.reception, document_number='99888', is_active=False
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), CREATE_IS_ACTIVE_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Member.objects.count(), count)
        self.assertEqual(Member.objects.filter(document_number='12345').count(), 1)
        self.assertTrue(Member.objects.get(pk=self.member.pk).is_active)

    def test_patch_is_active_false_deactivates_and_records_the_actor(self):
        before = self.snapshot()
        count = Member.objects.count()
        response = self.patch_member(self.reception, is_active=False)
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()['is_active'])
        self.member.refresh_from_db()
        self.assertFalse(self.member.is_active)
        self.assertEqual(self.member.updated_by, self.reception)
        self.assertEqual(self.member.created_by_id, before['created_by_id'])
        self.assertNotEqual(self.member.updated_at, before['updated_at'])
        self.assertEqual(Member.objects.count(), count)

    def test_delete_is_not_allowed_and_never_removes_a_member(self):
        self.login(self.admin)
        before = self.snapshot()
        response = self.client.delete(f'{MEMBERS_URL}{self.member.pk}/')
        self.assertEqual(response.status_code, 405)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Member.objects.count(), 1)
