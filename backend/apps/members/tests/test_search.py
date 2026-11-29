"""HTTP tests for member search and pagination (issue #5, T9).

Specs S20/S29: partial, accent- and case-insensitive search by name or
document number, 15 results per page, and zero results when the query is
absent, empty or whitespace-only. All assertions go through /api/members/;
the ORM is used only to build fixtures and to verify rejected writes.
"""

from datetime import date
from urllib.parse import urlencode

from django.test import TestCase

from apps.members.models import Member
from apps.members.tests._shared import (
    MEMBERS_URL,
    NOT_FOUND_BODY,
    MemberApiTestCase,
    payload,
    staff_user,
)

ENVELOPE_KEYS = {'count', 'next', 'previous', 'results'}


def create_member(first_name, last_name, document_number, document_type='CC'):
    """Build a valid stored member; the search tests exercise read endpoints."""
    return Member.objects.create(
        first_name=first_name,
        last_name=last_name,
        document_type=document_type,
        document_number=document_number,
        phone='3001234567',
        email='',
        birth_date=date(1990, 5, 4),
        emergency_contact_first_name='Luis',
        emergency_contact_last_name='Perez',
        emergency_contact_phone='3009876543',
        emergency_contact_relationship='Hermano',
    )


def result_ids(body):
    return [row['id'] for row in body['results']]


class SearchMatchingTests(MemberApiTestCase):
    """S20 matching rules, demonstrated against mixed accent/case spellings."""

    def setUp(self):
        super().setUp()
        self.ana = self.member  # Ana Pérez, CC 12345
        self.paola = create_member('Paola', 'Perez', '12346')
        self.jose = create_member('José', 'Ramírez', '23456')
        self.anabel = create_member('Anabel', 'Torres', '34567')
        self.ce = create_member('Marta', 'Ruiz', 'AB-123', document_type='CE')

    def search(self, query, actor=None, page=None):
        actor = self.admin if actor is None else actor
        self.login(actor)
        params = {'q': query}
        if page is not None:
            params['page'] = page
        response = self.client.get(f'{MEMBERS_URL}?{urlencode(params)}')
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIsInstance(body, dict)
        self.assertSetEqual(set(body), ENVELOPE_KEYS)
        return body

    def assert_zero_results(self, response):
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIsInstance(body, dict)
        self.assertSetEqual(set(body), ENVELOPE_KEYS)
        self.assertEqual(body['count'], 0)
        self.assertEqual(body['results'], [])
        self.assertIsNone(body['next'])
        self.assertIsNone(body['previous'])
        return body

    def test_s20_surname_search_ignores_accents_and_case(self):
        # 'Pérez' and 'Perez' are both stored; both spellings find both rows.
        for query in ('perez', 'Perez', 'PÉREZ'):
            with self.subTest(query=query):
                body = self.search(query)
                self.assertEqual(body['count'], 2)
                self.assertEqual(result_ids(body), [self.ana.pk, self.paola.pk])
                self.assertIsNone(body['next'])
                self.assertIsNone(body['previous'])

    def test_s20_first_name_search_ignores_accents_and_case(self):
        # 'José' is stored; unaccented and uppercase queries both find it.
        for query in ('jose', 'JOSÉ'):
            with self.subTest(query=query):
                body = self.search(query)
                self.assertEqual(body['count'], 1)
                self.assertEqual(result_ids(body), [self.jose.pk])

    def test_s20_partial_search_matches_prefix_and_infix(self):
        prefix = self.search('ana')
        self.assertEqual(prefix['count'], 2)
        self.assertEqual(result_ids(prefix), [self.ana.pk, self.anabel.pk])
        infix = self.search('bel')
        self.assertEqual(infix['count'], 1)
        self.assertEqual(result_ids(infix), [self.anabel.pk])

    def test_s20_document_number_search_uses_the_stored_normalization(self):
        # Both MVP document types are searchable, with the model's separator
        # stripping (CC '1.234-5' -> '12345', CE 'AB-123' -> 'AB123').
        for query, expected in (
            ('12.345', self.ana.pk),
            ('23456', self.jose.pk),
            ('ab-123', self.ce.pk),
            ('AB123', self.ce.pk),
        ):
            with self.subTest(query=query):
                body = self.search(query)
                self.assertEqual(body['count'], 1)
                self.assertEqual(result_ids(body), [expected])

    def test_s20_empty_query_returns_zero_results(self):
        self.login(self.admin)
        self.assert_zero_results(self.client.get(f'{MEMBERS_URL}?q='))

    def test_s20_absent_query_returns_zero_results(self):
        self.login(self.admin)
        self.assert_zero_results(self.client.get(MEMBERS_URL))

    def test_s20_whitespace_only_query_returns_zero_results(self):
        self.login(self.admin)
        for query in ('   ', '\t', ' - '):
            with self.subTest(query=query):
                url = f'{MEMBERS_URL}?{urlencode({"q": query})}'
                self.assert_zero_results(self.client.get(url))

    def test_s20_s24_professor_can_search_but_every_write_is_404(self):
        body = self.search('perez', actor=self.professor)
        self.assertEqual(body['count'], 2)
        self.assertEqual(result_ids(body), [self.ana.pk, self.paola.pk])

        missing = self.client.get(f'{MEMBERS_URL}999999/')
        before = self.snapshot()
        count = Member.objects.count()
        created = self.client.post(
            MEMBERS_URL, payload(document_number='99888'), content_type='application/json'
        )
        edited = self.client.patch(
            f'{MEMBERS_URL}{self.ana.pk}/', {'first_name': 'Other'},
            content_type='application/json',
        )
        replaced = self.client.put(
            f'{MEMBERS_URL}{self.ana.pk}/', payload(), content_type='application/json'
        )
        removed = self.client.delete(f'{MEMBERS_URL}{self.ana.pk}/')
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(missing.json(), NOT_FOUND_BODY)
        for response in (created, edited, replaced, removed):
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json(), NOT_FOUND_BODY)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(Member.objects.count(), count)


class SearchPaginationTests(TestCase):
    """S20 pagination: 15 per page, deterministic name order, full envelope."""

    def setUp(self):
        self.admin = staff_user('admin', 'owner')
        # Creation order is the reverse of name order, so an id-ordered or
        # insertion-ordered page would fail these assertions.
        created = [
            create_member(f'Nombre{n:02d}', 'Pérez', f'{10000 + n}')
            for n in range(20, 0, -1)
        ]
        self.expected_ids = [member.pk for member in reversed(created)]
        create_member('Otro', 'Apellido', '99999')

    def page(self, number):
        self.client.force_login(self.admin)
        url = f'{MEMBERS_URL}?{urlencode({"q": "perez", "page": number})}'
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIsInstance(body, dict)
        self.assertSetEqual(set(body), ENVELOPE_KEYS)
        return body

    def test_s20_first_page_has_exactly_15_results(self):
        body = self.page(1)
        self.assertEqual(body['count'], 20)
        self.assertEqual(len(body['results']), 15)
        self.assertEqual(result_ids(body), self.expected_ids[:15])
        self.assertIsNone(body['previous'])
        self.assertIn('page=2', body['next'])

    def test_s20_second_page_has_the_remainder_without_overlap(self):
        first = self.page(1)
        second = self.page(2)
        first_ids, second_ids = result_ids(first), result_ids(second)
        self.assertEqual(first['count'], 20)
        self.assertEqual(second['count'], 20)
        self.assertEqual(len(first_ids), 15)
        self.assertEqual(len(second_ids), 5)
        self.assertEqual(first_ids, self.expected_ids[:15])
        self.assertEqual(second_ids, self.expected_ids[15:])
        self.assertFalse(set(first_ids) & set(second_ids))
        self.assertIn('page=2', first['next'])
        self.assertIsNotNone(second['previous'])
        self.assertIn('q=perez', second['previous'])

    def test_s20_identical_requests_return_the_same_ordered_results(self):
        self.assertEqual(self.page(1), self.page(1))
        self.assertEqual(self.page(2), self.page(2))
        self.assertEqual(result_ids(self.page(1)), self.expected_ids[:15])
