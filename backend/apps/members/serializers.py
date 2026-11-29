"""Create/update validation for the members API (issue #5, T4).

The model owns persistence, normalization helpers and the deactivation
method; this serializer owns the rules the API must reject: document shape
and per-type uniqueness (S8-S10), the admin-only document number (S14/S23),
phone format with a non-blocking duplicate warning (S16), case-insensitive
unique email among non-empty values (S17/S31), age (S18) and a complete
emergency contact (S19).
"""

import re

from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.fields import empty

from apps.members.models import (
    Member,
    is_adult,
    normalize_document_number,
    normalize_phone_number,
)

CC_PATTERN = re.compile(r'[0-9]{5,10}')
CE_PATTERN = re.compile(r'[A-Z0-9]{1,20}')
PHONE_PATTERN = re.compile(r'3[0-9]{9}')

CC_FORMAT_MESSAGE = 'CC document numbers must be 5 to 10 digits.'
CE_FORMAT_MESSAGE = 'CE document numbers must be at most 20 alphanumeric characters.'
ADMIN_ONLY_MESSAGE = 'Only an admin may change the document number.'
DUPLICATE_DOCUMENT_MESSAGE = (
    'A member with this document type and number already exists.'
)
PHONE_FORMAT_MESSAGE = 'Phone must have 10 digits and start with 3.'
PHONE_WARNING_MESSAGE = 'Another member already uses this phone number.'
DUPLICATE_EMAIL_MESSAGE = 'A member with this email already exists.'
ADULT_MESSAGE = 'Member must be at least 18 years old.'


class MemberSerializer(serializers.ModelSerializer):
    """Validation and representation of a member (S22 audit included)."""

    # Declared explicitly so the per-type length rules below produce their
    # own messages instead of DRF's generic max-length error.
    document_number = serializers.CharField(
        error_messages={
            'required': 'This field is required.',
            'blank': 'This field may not be blank.',
        }
    )

    class Meta:
        model = Member
        fields = (
            'id',
            'first_name',
            'last_name',
            'document_type',
            'document_number',
            'phone',
            'email',
            'birth_date',
            'emergency_contact_first_name',
            'emergency_contact_last_name',
            'emergency_contact_phone',
            'emergency_contact_relationship',
            'is_active',
            'created_by',
            'created_at',
            'updated_by',
            'updated_at',
        )
        read_only_fields = (
            'id',
            'created_by',
            'created_at',
            'updated_by',
            'updated_at',
        )
        # The model constraint is checked below so a duplicate is a field
        # error on document_number, not a non_field_errors validator message.
        validators = []
        extra_kwargs = {
            field: {
                'error_messages': {
                    'required': 'This field is required.',
                    'blank': 'This field may not be blank.',
                }
            }
            for field in (
                'first_name',
                'last_name',
                'document_type',
                'phone',
                'birth_date',
                'emergency_contact_first_name',
                'emergency_contact_last_name',
                'emergency_contact_phone',
                'emergency_contact_relationship',
            )
        }

    def run_validation(self, data=empty):
        # Warnings are non-blocking (S16): the view copies them into the
        # response body, while errors below still abort the write.
        self.warnings = {}
        return super().run_validation(data)

    def validate_document_number(self, value):
        return normalize_document_number(value)

    def validate_phone(self, value):
        number = normalize_phone_number(value)
        if not PHONE_PATTERN.fullmatch(number):
            raise serializers.ValidationError(PHONE_FORMAT_MESSAGE)
        return number

    def validate_email(self, value):
        return value.strip().lower()

    def validate_birth_date(self, value):
        # S18: exact "today - 18 years"; is_adult clamps 29 February in a
        # non-leap cutoff year to 28 February.
        if not is_adult(value):
            raise serializers.ValidationError(ADULT_MESSAGE)
        return value

    def validate(self, attrs):
        instance = self.instance
        document_type = attrs.get(
            'document_type', instance.document_type if instance is not None else None
        )
        document_number = attrs.get(
            'document_number', instance.document_number if instance is not None else None
        )

        if document_type == 'CC' and not CC_PATTERN.fullmatch(document_number or ''):
            raise serializers.ValidationError({'document_number': [CC_FORMAT_MESSAGE]})
        if document_type == 'CE' and not CE_PATTERN.fullmatch(document_number or ''):
            raise serializers.ValidationError({'document_number': [CE_FORMAT_MESSAGE]})

        # S23 is a field error with 403 semantics, not a generic 403: the
        # SPA can attach it to document_number. Sending the stored value back
        # unchanged is not an edit.
        if (
            instance is not None
            and 'document_number' in attrs
            and attrs['document_number'] != instance.document_number
            and self.request_user().role != 'admin'
        ):
            raise PermissionDenied({'document_number': [ADMIN_ONLY_MESSAGE]})

        if document_number and document_type:
            duplicates = Member.objects.filter(
                document_type=document_type, document_number=document_number
            )
            if instance is not None:
                duplicates = duplicates.exclude(pk=instance.pk)
            if duplicates.exists():
                raise serializers.ValidationError(
                    {'document_number': [DUPLICATE_DOCUMENT_MESSAGE]}
                )

        email = attrs.get('email')
        if email:
            duplicates = Member.objects.filter(email__iexact=email)
            if instance is not None:
                duplicates = duplicates.exclude(pk=instance.pk)
            if duplicates.exists():
                raise serializers.ValidationError({'email': [DUPLICATE_EMAIL_MESSAGE]})

        phone = attrs.get('phone')
        if phone:
            duplicates = Member.objects.filter(phone=phone)
            if instance is not None:
                duplicates = duplicates.exclude(pk=instance.pk)
            if duplicates.exists():
                self.warnings['phone'] = [PHONE_WARNING_MESSAGE]

        return attrs

    def request_user(self):
        request = self.context.get('request')
        if request is None:
            return None
        return request.user

    def create(self, validated_data):
        actor = self.request_user()
        if actor is not None and actor.is_authenticated:
            validated_data.setdefault('created_by', actor)
            validated_data.setdefault('updated_by', actor)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        actor = self.request_user()
        is_active = validated_data.pop('is_active', empty)
        deactivate = is_active is False
        if is_active is not empty and not deactivate:
            validated_data['is_active'] = is_active
        if actor is not None and actor.is_authenticated:
            validated_data['updated_by'] = actor
        if validated_data:
            instance = super().update(instance, validated_data)
        if deactivate:
            # S25/S32: the API never writes the state itself.
            instance.deactivate(actor)
        return instance
