"""Role tests for the memberships API (issue #6, T2: S1, S5).

Only the admin writes; reception reads; the profesor role is not declared for
this resource, so it answers the same 404 a missing plan answers. 403 stays
reserved for CSRF failures, exactly as the rest of the API does. Every rule is
exercised through /api/memberships/; ORM reads only verify the stored row after
a request.
"""

from django.test import Client

from apps.memberships.models import Membership
from apps.memberships.tests._shared import (
    MEMBERSHIPS_URL,
    NOT_FOUND_BODY,
    MembershipApiTestCase,
    plan_payload,
)


class AdminTests(MembershipApiTestCase):
    """S1: the admin creates, edits and enables/disables."""

    def test_admin_creates_edits_and_disables(self):
        created = self.post_plan(self.admin, name='Trimestral', duration_days=90)
        self.assertEqual(created.status_code, 201)
        plan_id = created.json()['id']

        edited = self.patch_plan(self.admin, plan_id, duration_days=120, price_cop=0)
        self.assertEqual(edited.status_code, 200)
        self.assertEqual(edited.json()['duration_days'], 120)
        self.assertEqual(edited.json()['price_cop'], 0)

        disabled = self.patch_plan(self.admin, plan_id, is_enabled=False)
        self.assertEqual(disabled.status_code, 200)
        self.assertFalse(disabled.json()['is_enabled'])
        stored = Membership.objects.get(pk=plan_id)
        self.assertEqual(stored.duration_days, 120)
        self.assertEqual(stored.price_cop, 0)
        self.assertFalse(stored.is_enabled)
        self.assertEqual(stored.updated_by, self.admin)


class ReceptionTests(MembershipApiTestCase):
    """S1: reception reads and never writes."""

    def test_reception_lists_and_retrieves(self):
        self.login(self.reception)
        listing = self.client.get(MEMBERSHIPS_URL)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual([row['id'] for row in listing.json()], [self.plan.pk])
        detail = self.client.get(f'{MEMBERSHIPS_URL}{self.plan.pk}/')
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()['name'], 'Mensual')
        self.assertEqual(detail.json()['duration_days'], 30)
        self.assertEqual(detail.json()['price_cop'], 80000)
        self.assertTrue(detail.json()['is_enabled'])

    def test_reception_writes_are_rejected_and_persist_nothing(self):
        before = self.snapshot()
        count = Membership.objects.count()
        self.login(self.reception)
        created = self.client.post(
            MEMBERSHIPS_URL, plan_payload(name='Trimestral'), content_type='application/json'
        )
        edited = self.client.patch(
            f'{MEMBERSHIPS_URL}{self.plan.pk}/', {'price_cop': 1},
            content_type='application/json',
        )
        replaced = self.client.put(
            f'{MEMBERSHIPS_URL}{self.plan.pk}/', plan_payload(price_cop=1),
            content_type='application/json',
        )
        removed = self.client.delete(f'{MEMBERSHIPS_URL}{self.plan.pk}/')
        for response in (created, edited, replaced, removed):
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json(), NOT_FOUND_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)


class ProfessorTests(MembershipApiTestCase):
    """S1: the resource is undeclared for the profesor role, so it is invisible."""

    def test_professor_gets_the_missing_resource_404_on_list_and_detail(self):
        self.login(self.professor)
        listing = self.client.get(MEMBERSHIPS_URL)
        detail = self.client.get(f'{MEMBERSHIPS_URL}{self.plan.pk}/')
        missing = self.client.get(f'{MEMBERSHIPS_URL}999999/')
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(missing.json(), NOT_FOUND_BODY)
        for response in (listing, detail):
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json(), missing.json())

    def test_professor_writes_are_rejected_and_persist_nothing(self):
        before = self.snapshot()
        count = Membership.objects.count()
        self.login(self.professor)
        created = self.client.post(MEMBERSHIPS_URL, plan_payload(), content_type='application/json')
        edited = self.client.patch(
            f'{MEMBERSHIPS_URL}{self.plan.pk}/', {'is_enabled': False},
            content_type='application/json',
        )
        for response in (created, edited):
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json(), NOT_FOUND_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)


class AnonymousTests(MembershipApiTestCase):
    """No session at all: every verb answers the 404 a missing plan answers."""

    def test_anonymous_gets_the_missing_plan_404_on_every_verb_and_nothing_changes(self):
        before = self.snapshot()
        count = Membership.objects.count()
        missing = self.client.get(f'{MEMBERSHIPS_URL}999999/')
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(missing.json(), NOT_FOUND_BODY)
        requests = (
            ('get', MEMBERSHIPS_URL, None),
            ('get', f'{MEMBERSHIPS_URL}{self.plan.pk}/', None),
            ('post', MEMBERSHIPS_URL, plan_payload(name='Trimestral')),
            ('put', f'{MEMBERSHIPS_URL}{self.plan.pk}/', plan_payload(price_cop=1)),
            ('patch', f'{MEMBERSHIPS_URL}{self.plan.pk}/', {'is_enabled': False}),
            ('delete', f'{MEMBERSHIPS_URL}{self.plan.pk}/', None),
        )
        for method, url, payload in requests:
            with self.subTest(method=method, url=url):
                if payload is None:
                    response = getattr(self.client, method)(url)
                else:
                    response = getattr(self.client, method)(
                        url, payload, content_type='application/json'
                    )
                self.assertEqual(response.status_code, 404)
                self.assertEqual(response.json(), missing.json())
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)


class CsrfTokenDoesNotUpgradeRoleTests(MembershipApiTestCase):
    """A valid CSRF token authenticates the request, never the role (S1).

    CsrfTests already proves the same token lets the admin write, so a 404 here
    is the role gate answering and not a CSRF failure (which is a 403).
    """

    def csrf_client(self):
        client = Client(enforce_csrf_checks=True)
        client.get('/api/auth/csrf/')
        return client, client.cookies['csrftoken'].value

    def test_a_valid_csrf_token_does_not_upgrade_a_role(self):
        before = self.snapshot()
        count = Membership.objects.count()
        writes = (
            ('post', MEMBERSHIPS_URL, plan_payload(name='Trimestral')),
            ('patch', f'{MEMBERSHIPS_URL}{self.plan.pk}/', {'is_enabled': False}),
            ('delete', f'{MEMBERSHIPS_URL}{self.plan.pk}/', None),
        )
        for actor in (self.reception, self.professor, None):
            for method, url, payload in writes:
                with self.subTest(role=getattr(actor, 'role', 'anonymous'), method=method):
                    client, token = self.csrf_client()
                    if actor is not None:
                        client.force_login(actor)
                    if payload is None:
                        response = getattr(client, method)(url, HTTP_X_CSRFTOKEN=token)
                    else:
                        response = getattr(client, method)(
                            url, payload, content_type='application/json',
                            HTTP_X_CSRFTOKEN=token,
                        )
                    self.assertEqual(response.status_code, 404)
                    self.assertEqual(response.json(), NOT_FOUND_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Membership.objects.count(), count)


class CsrfTests(MembershipApiTestCase):
    """S1: 403 is produced by CSRF and by nothing else in this contract."""

    def setUp(self):
        super().setUp()
        # The SPA client: Django's test client skips CSRF checks by default,
        # and DRF's own CSRF enforcement honors that skip flag.
        self.client = Client(enforce_csrf_checks=True)
        self.login(self.admin)

    def test_a_write_without_the_csrf_header_is_403(self):
        response = self.client.post(
            MEMBERSHIPS_URL, plan_payload(name='Trimestral'),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 403)
        self.assertIn('CSRF', response.json()['detail'])
        self.assertEqual(Membership.objects.count(), 1)

    def test_a_write_with_the_csrf_header_passes(self):
        self.client.get('/api/auth/csrf/')
        token = self.client.cookies['csrftoken'].value
        response = self.client.post(
            MEMBERSHIPS_URL, plan_payload(name='Trimestral'),
            content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(Membership.objects.count(), 2)
