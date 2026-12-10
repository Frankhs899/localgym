"""Reusable audit fields for the Fase 1 business models (issue #5: S22, S28).

Only staff accounts log in (S2); the users recorded here are the *actors*,
not the business records themselves. Concrete models override both actor
fields to supply their own reverse accessor names, so a user's related
objects stay unambiguous across apps.
"""

from django.conf import settings
from django.db import models


class AuditableModel(models.Model):
    """Abstract base with who/when fields for creation and last update (S22)."""

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='+',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='+',
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True
