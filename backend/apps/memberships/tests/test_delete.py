"""Delete tests for the memberships API (issue #6, T3: S7, S1).

S7 allows the hard delete of a plan only when it was never assigned. There is
no assignment table yet, so nothing can have been assigned and the guard has
nothing to check: this module pins the route, its answer and the role map
around it. The "already assigned" rejection arrives with the assignment slice
(L7 of the feature doc).
"""

from django.test import Client

from apps.memberships.models import Membership
from apps.memberships.tests._shared import (
    MEMBERSHIPS_URL,
    NOT_FOUND_BODY,
    MembershipApiTestCase,
)


class HardDeleteTests(MembershipApiTestCase):
    """S7: the admin hard-deletes a plan that was never assigned."""

    def test_admin_deletes_a_never_assigned_plan(self):
        count = Membership.objects.count()
        deleted = self.delete_plan(self.admin)
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(Membership.objects.count(), count - 1)
        self.assertFalse(Membership.objects.filter(pk=self.plan.pk).exists())
        self.login(self.admin)
        missing = self.client.get(f'{MEMBERSHIPS_URL}{self.plan.pk}/')
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(missing.json(), NOT_FOUND_BODY)

    def test_deleting_an_unknown_plan_answers_the_same_404(self):
        self.login(self.admin)
        response = self.client.delete(f'{MEMBERSHIPS_URL}999999/')
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), NOT_FOUND_BODY)


class DeletePermissionTests(MembershipApiTestCase):
    """S1: only the admin deletes; every other request gets the missing 404."""

    def test_reception_delete_is_rejected_and_the_row_survives(self):
        before = self.snapshot()
        count = Membership.objects.count()
        deleted = self.delete_plan(self.reception)
        self.assertEqual(deleted.status_code, 404)
        self.assertEqual(deleted.json(), NOT_FOUND_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)

    def test_professor_delete_answers_404_and_the_row_survives(self):
        before = self.snapshot()
        count = Membership.objects.count()
        deleted = self.delete_plan(self.professor)
        self.assertEqual(deleted.status_code, 404)
        self.assertEqual(deleted.json(), NOT_FOUND_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)

    def test_anonymous_delete_answers_404_and_the_row_survives(self):
        before = self.snapshot()
        count = Membership.objects.count()
        deleted = self.client.delete(f'{MEMBERSHIPS_URL}{self.plan.pk}/')
        self.assertEqual(deleted.status_code, 404)
        self.assertEqual(deleted.json(), NOT_FOUND_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)

    def test_an_admin_delete_without_the_csrf_token_is_403_and_the_row_survives(self):
        self.client = Client(enforce_csrf_checks=True)
        self.login(self.admin)
        before = self.snapshot()
        count = Membership.objects.count()
        deleted = self.client.delete(f'{MEMBERSHIPS_URL}{self.plan.pk}/')
        self.assertEqual(deleted.status_code, 403)
        self.assertIn('CSRF', deleted.json()['detail'])
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)
