"""Create/update validation for the members API (issue #5, T4).

The model owns persistence, normalization helpers and the deactivation
method; this serializer owns the rules the API must reject: document shape
and per-type uniqueness (S8-S10), the admin-only document number (S14/S23),
phone format with a non-blocking duplicate warning on the member phone (S16),
the same format on the emergency contact without any advisory (S8), the blank
message for an empty birth date (S9), case-insensitive unique email among
non-empty values (S17/S31), age (S18) and a complete emergency contact (S19).
"""

from django.urls import reverse
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.fields import empty

from apps.members.models import (
    CC_FORMAT_MESSAGE,
    CC_PATTERN,
    CE_FORMAT_MESSAGE,
    CE_PATTERN,
    PHONE_FORMAT_MESSAGE,
    PHONE_PATTERN,
    Member,
    is_adult,
    normalize_document_number,
    normalize_phone_number,
)

ADMIN_ONLY_MESSAGE = 'Solo un administrador puede cambiar el número de documento.'
ADMIN_ONLY_TYPE_MESSAGE = 'Solo un administrador puede cambiar el tipo de documento.'
CREATE_IS_ACTIVE_MESSAGE = 'No se puede establecer el estado al crear un socio.'
DUPLICATE_DOCUMENT_MESSAGE = (
    'Ya existe un socio con este tipo y número de documento.'
)
PHONE_WARNING_MESSAGE = 'Otro socio ya usa este número de teléfono.'
DUPLICATE_EMAIL_MESSAGE = 'Ya existe un socio con este correo electrónico.'
ADULT_MESSAGE = 'El socio debe tener al menos 18 años.'


class BlankAsRequiredDateField(serializers.DateField):
    """An empty date is a missing value, not a bad format (S9).

    The blank copy is DRF's own, shared with CharField; format errors stay
    with DateField's ``invalid`` message.
    """

    default_error_messages = {
        'blank': serializers.CharField.default_error_messages['blank'],
    }

    def to_internal_value(self, data):
        # R3-2: any blank string is a missing value, not a bad format.
        if isinstance(data, str) and not data.strip():
            self.fail('blank')
        return super().to_internal_value(data)


class MemberSerializer(serializers.ModelSerializer):
    """Validation and representation of a member (S22 audit included)."""

    # The photo is read-only here: bytes are written only by the dedicated
    # authenticated endpoint, which also owns the URL representation (S21).
    photo = serializers.SerializerMethodField()

    # Declared explicitly so the per-type length rules below produce their
    # own messages instead of DRF's generic max-length error.
    document_number = serializers.CharField()
    # S9: DRF parses dates at field level, so validate_birth_date() never
    # sees an empty string; the field itself must choose the blank copy.
    birth_date = BlankAsRequiredDateField()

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
            'photo',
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

    def run_validation(self, data=empty):
        # Warnings are non-blocking (S16): the view copies them into the
        # response body, while errors below still abort the write.
        self.warnings = {}
        return super().run_validation(data)

    def to_internal_value(self, data):
        # Creation never goes through deactivate() (S25/S32), so it must not
        # accept a state field at all — neither false nor true.
        if self.instance is None and 'is_active' in data:
            raise serializers.ValidationError(
                {'is_active': [CREATE_IS_ACTIVE_MESSAGE]}
            )
        return super().to_internal_value(data)

    def validate_document_number(self, value):
        return normalize_document_number(value)

    def _validated_phone(self, value):
        """S8/S16: one rule and one literal message for both phone fields."""
        number = normalize_phone_number(value)
        if not PHONE_PATTERN.fullmatch(number):
            raise serializers.ValidationError(PHONE_FORMAT_MESSAGE)
        return number

    def validate_phone(self, value):
        return self._validated_phone(value)

    def validate_emergency_contact_phone(self, value):
        # No duplicate advisory: two members may share an emergency contact.
        return self._validated_phone(value)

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
        # SPA can attach it to the changed field. Resending a stored value is
        # not an edit; changing the type changes the document identity too.
        if instance is not None:
            role = getattr(self.request_user(), 'role', None)
            if (
                'document_number' in attrs
                and attrs['document_number'] != instance.document_number
                and role != 'admin'
            ):
                raise PermissionDenied({'document_number': [ADMIN_ONLY_MESSAGE]})
            if (
                'document_type' in attrs
                and attrs['document_type'] != instance.document_type
                and role != 'admin'
            ):
                raise PermissionDenied({'document_type': [ADMIN_ONLY_TYPE_MESSAGE]})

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

    def get_photo(self, member):
        if not member.photo:
            return None
        return reverse('member-photo', args=[member.pk])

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
