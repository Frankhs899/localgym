"""Member domain: gym customers managed by staff, never system users (S2, S28).

Field names are English (S28). Format validation — document shape, 10-digit
Colombian phone, 18-year minimum, case-insensitive unique email, emergency
contact completeness — belongs to the serializer (T4); this module owns the
normalization helpers, persistence, the per-type document constraint and the
single deactivation path (S9, S10, S16, S25, S32).
"""

import re
from calendar import monthrange
from datetime import date

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import AuditableModel

# Only the written prefixes are removed: a bare "57" is a different number.
PHONE_PREFIX_RE = re.compile(r'^(?:\+57|0057)')


def normalize_document_number(value):
    """Trim, uppercase and drop every separator (S10, L3)."""
    return ''.join(character for character in value.strip().upper() if character.isalnum())


def normalize_phone_number(value):
    """Drop separators and a leading +57/0057 prefix (S16).

    The '+' survives the separator pass so the two prefixes stay distinct
    from a number that merely starts with 57.
    """
    local_number = re.sub(r'[^0-9+]', '', value.strip())
    return PHONE_PREFIX_RE.sub('', local_number, count=1)


def is_adult(birth_date, today=None):
    """Whether birth_date is at or before today minus 18 years (S18, L3).

    A 29 February cutoff is clamped to the last day of February in the
    target year. Validators can pass an explicit ``today`` for determinism.
    """
    if today is None:
        today = timezone.localdate()
    cutoff_year = today.year - 18
    cutoff_day = min(today.day, monthrange(cutoff_year, today.month)[1])
    return birth_date <= date(cutoff_year, today.month, cutoff_day)


class Member(AuditableModel):
    """A gym member; inactive rows are kept forever (S11, S12, S26)."""

    class DocumentType(models.TextChoices):
        CC = 'CC', 'CC'
        CE = 'CE', 'CE'

    first_name = models.CharField(max_length=150)
    last_name = models.CharField(max_length=150)
    document_type = models.CharField(max_length=2, choices=DocumentType.choices)
    # CC is 5-10 digits, CE up to 20 alphanumeric characters (S8).
    document_number = models.CharField(max_length=20)
    phone = models.CharField(max_length=20)
    # S17/S31: optional and case-insensitively unique, enforced in the
    # serializer; SQLite has no portable case-insensitive constraint.
    email = models.EmailField(blank=True)
    birth_date = models.DateField()
    emergency_contact_first_name = models.CharField(max_length=150)
    emergency_contact_last_name = models.CharField(max_length=150)
    emergency_contact_phone = models.CharField(max_length=20)
    emergency_contact_relationship = models.CharField(max_length=50)
    is_active = models.BooleanField(default=True)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='created_members',
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='updated_members',
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['document_type', 'document_number'],
                name='unique_member_document_per_type',
            ),
        ]

    def __str__(self):
        return f'{self.first_name} {self.last_name}'

    def save(self, *args, **kwargs):
        # Normalize on every write so the composite constraint (S9) compares
        # the same representation the API sees (S10/S16).
        if self.document_number:
            self.document_number = normalize_document_number(self.document_number)
        if self.phone:
            self.phone = normalize_phone_number(self.phone)
        return super().save(*args, **kwargs)

    def deactivate(self, actor):
        """The one logical-deactivation path: never delete the row (S25, S32)."""
        self.is_active = False
        self.updated_by = actor
        self.save(update_fields=['is_active', 'updated_by', 'updated_at'])
