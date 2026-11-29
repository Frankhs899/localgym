"""Model-level tests for the reusable audit base (issue #5, slice 1)."""

from django.db import models
from django.test import SimpleTestCase

from apps.core.models import AuditableModel


class AuditableModelTests(SimpleTestCase):
    def test_base_is_abstract_and_declares_the_four_audit_fields(self):
        self.assertTrue(AuditableModel._meta.abstract)
        field_names = {field.name for field in AuditableModel._meta.get_fields()}
        self.assertIn('created_by', field_names)
        self.assertIn('created_at', field_names)
        self.assertIn('updated_by', field_names)
        self.assertIn('updated_at', field_names)

    def test_actor_foreign_keys_are_nullable_and_set_null(self):
        created_by = AuditableModel._meta.get_field('created_by')
        updated_by = AuditableModel._meta.get_field('updated_by')
        for field in (created_by, updated_by):
            with self.subTest(field=field.name):
                self.assertIsInstance(field, models.ForeignKey)
                self.assertTrue(field.null)
                self.assertEqual(field.remote_field.on_delete, models.SET_NULL)
        self.assertEqual(created_by.remote_field.related_name, '+')
