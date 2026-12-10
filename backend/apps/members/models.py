"""Member domain: gym customers managed by staff, never system users (S2, S28).

Field names are English (S28). This module owns the normalization helpers,
persistence, the per-type document constraint and the single deactivation
path (S9, S10, S25, S32). The document format, both phone formats and
emergency-contact completeness (S8, S16, S19) are shared by the serializer's
field-keyed errors and ``Member.clean()``, which lets the Django admin enforce
the same rules through ``ModelForm.full_clean()``. Stored rows are never
rewritten: an edit through the API or admin must name the offending field.
"""

import re
from calendar import monthrange
from datetime import date
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import NON_FIELD_ERRORS, ValidationError
from django.db import models
from django.utils import timezone

from apps.core.models import AuditableModel

# Only the written prefixes are removed: a bare "57" is a different number.
PHONE_PREFIX_RE = re.compile(r'^(?:\+57|0057)')

# Shared validation rules: the serializer reports them as field errors and
# Member.clean() applies them to the admin's ModelForm (S8, S16, S19).
CC_PATTERN = re.compile(r'[0-9]{5,10}')
CE_PATTERN = re.compile(r'[A-Z0-9]{1,20}')
PHONE_PATTERN = re.compile(r'3[0-9]{9}')
CC_FORMAT_MESSAGE = 'El número de documento CC debe tener entre 5 y 10 dígitos.'
CE_FORMAT_MESSAGE = (
    'El número de documento CE debe tener como máximo 20 caracteres alfanuméricos.'
)
PHONE_FORMAT_MESSAGE = 'El teléfono debe tener 10 dígitos y empezar por 3.'
EMERGENCY_CONTACT_FIELDS = (
    'emergency_contact_first_name',
    'emergency_contact_last_name',
    'emergency_contact_phone',
    'emergency_contact_relationship',
)
EMERGENCY_CONTACT_MESSAGE = (
    'El contacto de emergencia requiere nombre, apellido, teléfono y parentesco.'
)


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


def member_photo_path(instance, filename):
    """Server-generated uuid4 path; the client's filename is never used (S21)."""
    return f'socios/{uuid4()}.jpg'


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
    # One optional photo per member; the upload endpoint owns the processed
    # bytes. editable=False keeps ModelForms/admin from writing raw files.
    photo = models.ImageField(upload_to=member_photo_path, blank=True, editable=False)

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
        # R3-1/L13: only a value the caller writes is normalized. A field left
        # exactly as stored stays byte-for-byte, so an unrelated save() cannot
        # silently rewrite a legacy row (S10). document_number, phone and
        # emergency_contact_phone all follow this one rule; clean() and the
        # serializer keep owning format validation.
        stored = None
        if self.pk is not None:
            stored = (
                Member.objects.filter(pk=self.pk)
                .values_list('document_number', 'phone', 'emergency_contact_phone')
                .first()
            )
        rules = (
            ('document_number', normalize_document_number),
            ('phone', normalize_phone_number),
            ('emergency_contact_phone', normalize_phone_number),
        )
        for index, (field, normalize) in enumerate(rules):
            value = getattr(self, field)
            # ``stored is None`` covers both a new member and a pk whose row
            # no longer exists: .first() returning None means there is nothing
            # to preserve, so the value normalizes like a fresh write.
            if value and (stored is None or value != stored[index]):
                setattr(self, field, normalize(value))
        return super().save(*args, **kwargs)

    def clean(self):
        """Enforce the shared write rules for ModelForm/admin paths.

        ``save()`` deliberately does not call ``full_clean()``: the serializer
        must keep its own field-keyed errors and their ordering.
        """
        if self.document_number:
            self.document_number = normalize_document_number(self.document_number)
        if self.phone:
            self.phone = normalize_phone_number(self.phone)
        # Presence is judged on what was submitted: a word is an invalid
        # phone, not a missing emergency contact.
        missing_contact = any(
            not (getattr(self, name) or '').strip() for name in EMERGENCY_CONTACT_FIELDS
        )
        emergency_phone = self.emergency_contact_phone
        if emergency_phone:
            self.emergency_contact_phone = normalize_phone_number(emergency_phone)

        errors = {}
        document_number = self.document_number or ''
        if self.document_type == self.DocumentType.CC and not CC_PATTERN.fullmatch(
            document_number
        ):
            errors['document_number'] = [CC_FORMAT_MESSAGE]
        elif self.document_type == self.DocumentType.CE and not CE_PATTERN.fullmatch(
            document_number
        ):
            errors['document_number'] = [CE_FORMAT_MESSAGE]
        if self.phone and not PHONE_PATTERN.fullmatch(self.phone):
            errors['phone'] = [PHONE_FORMAT_MESSAGE]
        # A non-empty value that normalizes to nothing (e.g. a word) is an
        # invalid phone, not the blank emergency contact handled below.
        if emergency_phone and not PHONE_PATTERN.fullmatch(
            self.emergency_contact_phone or ''
        ):
            errors['emergency_contact_phone'] = [PHONE_FORMAT_MESSAGE]
        if missing_contact:
            errors[NON_FIELD_ERRORS] = [EMERGENCY_CONTACT_MESSAGE]
        if errors:
            raise ValidationError(errors)

    def deactivate(self, actor):
        """The one logical-deactivation path: never delete the row (S25, S32)."""
        self.is_active = False
        self.updated_by = actor
        self.save(update_fields=['is_active', 'updated_by', 'updated_at'])
