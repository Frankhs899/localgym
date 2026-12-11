"""Membership plan catalog (issue #6, slice 1: S2, S3, S9).

The catalog holds the offer: what a plan includes, how long it lasts and what
it costs today. It is never the source of truth of what was charged (S11): the
assignment copies name, duration and price into its own row, so editing or
disabling a plan here never rewrites the past.

The name is stored normalized and compared over that stored value (S3), so the
uniqueness is a database unique index and not a serializer-only check.
"""

from django.core.validators import MaxLengthValidator, MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.models import AuditableModel

NAME_MAX_LENGTH = 255
DESCRIPTION_MAX_LENGTH = 500
DURATION_DAYS_MIN = 1
DURATION_DAYS_MAX = 365


def normalize_plan_name(value):
    """Trim, collapse internal whitespace and apply strict capital case (S3).

    Collapsing also removes the leading and trailing spaces, and every
    space-separated word keeps only its first letter upper case, so the
    acronym ``VIP`` is stored as ``Vip`` (owner decision, L4).
    """
    words = value.split()
    return ' '.join(word[:1].upper() + word[1:].lower() for word in words)


class Membership(AuditableModel):
    """A plan in the catalog, never the record of what was charged (S11)."""

    name = models.CharField(
        max_length=NAME_MAX_LENGTH,
        unique=True,
        verbose_name='nombre',
    )
    duration_days = models.PositiveIntegerField(
        validators=[MinValueValidator(DURATION_DAYS_MIN), MaxValueValidator(DURATION_DAYS_MAX)],
        verbose_name='duración en días',
    )
    price_cop = models.PositiveBigIntegerField(
        validators=[MinValueValidator(0)],
        verbose_name='precio (COP)',
    )
    # A TextField is the multiline form widget, and unlike CharField it derives
    # no length validator from max_length, so the 500 limit is declared here.
    description = models.TextField(
        max_length=DESCRIPTION_MAX_LENGTH,
        blank=True,
        default='',
        validators=[MaxLengthValidator(DESCRIPTION_MAX_LENGTH)],
        verbose_name='descripción',
    )
    is_enabled = models.BooleanField(default=True, verbose_name='habilitada')

    class Meta:
        verbose_name = 'membresía'
        verbose_name_plural = 'membresías'

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        self.name = normalize_plan_name(self.name)
        return super().save(*args, **kwargs)

    def clean(self):
        """Normalize before validation for the ModelForm/admin paths (S3)."""
        self.name = normalize_plan_name(self.name)
        super().clean()
