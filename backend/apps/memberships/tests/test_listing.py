"""Listing tests for the memberships API (issue #6, T2: S8).

The catalog is listed whole: every plan, enabled or disabled, ordered
alphabetically by name, with the enabled flag in the payload, without
pagination and without search.
"""

from apps.memberships.tests._shared import MEMBERSHIPS_URL, MembershipApiTestCase


class ListingTests(MembershipApiTestCase):
    def test_listing_is_alphabetical_includes_disabled_plans_and_is_unpaginated(self):
        self.create_plan(name='Trimestral', duration_days=90, price_cop=200000)
        self.create_plan(name='anual', duration_days=365, price_cop=800000)
        self.create_plan(name='Vip', duration_days=30, price_cop=0, is_enabled=False)
        self.login(self.reception)
        response = self.client.get(MEMBERSHIPS_URL)
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIsInstance(body, list)
        self.assertEqual(
            [row['name'] for row in body],
            ['Anual', 'Mensual', 'Trimestral', 'Vip'],
        )
        self.assertEqual(
            [(row['name'], row['is_enabled']) for row in body],
            [('Anual', True), ('Mensual', True), ('Trimestral', True), ('Vip', False)],
        )

    def test_listing_answers_a_bare_array_past_any_page_size(self):
        """S8: a page-size style query never slices the catalog nor reorders it."""
        for index in range(20):
            self.create_plan(
                name=f'Plan {index:02d}',
                duration_days=30,
                price_cop=1000 * (index + 1),
                is_enabled=index % 2 == 0,
            )
        self.login(self.reception)
        response = self.client.get(
            f'{MEMBERSHIPS_URL}?limit=2&offset=0&page=1&page_size=2&ordering=-price_cop'
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIsInstance(body, list)
        self.assertEqual(
            [row['name'] for row in body],
            ['Mensual'] + [f'Plan {index:02d}' for index in range(20)],
        )
        self.assertIn(False, [row['is_enabled'] for row in body])

    def test_listing_ignores_search_and_pagination_parameters(self):
        self.create_plan(name='Trimestral', duration_days=90, price_cop=200000)
        self.login(self.reception)
        response = self.client.get(f'{MEMBERSHIPS_URL}?q=trim&page=1&page_size=1')
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIsInstance(body, list)
        self.assertEqual([row['name'] for row in body], ['Mensual', 'Trimestral'])
