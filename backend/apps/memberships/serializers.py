"""Validation and representation for the memberships API (issue #6, T2: S3, S6).

The model owns persistence and the name normalization; this serializer owns
what the API must reject: a duplicate name compared over the normalized value,
with the database unique index as the last net. The duration and price ranges
(S2), the description length, the blank and the required messages all come from
the model validators and DRF's ``es`` catalog, so no literal ``error_messages``
shadows the translation (``odd/tasks/validaciones-es.md``). The single
exception is the price's ``invalid`` message, which DRF's catalog ships only in
English for ``BigIntegerField``: that one key is written in Spanish here.
"""

from django.db import IntegrityError, transaction
from rest_framework import serializers

from apps.memberships.models import Membership, normalize_plan_name

DUPLICATE_NAME_MESSAGE = 'Ya existe una membresía con este nombre.'
# S2: DRF's ``BigIntegerField`` declares its ``invalid`` message with no
# translation in DRF's ``es`` catalog (``IntegerField`` does have one), so a
# decimal or non-numeric price would reach the SPA in English. The sentence is
# the one DRF's catalog already gives ``duration_days``, so both fields of the
# same form read alike, and it is pinned for ``invalid`` only: ``required``,
# ``null``, ``min_value``, ``max_value`` and ``max_string_length`` keep coming
# from the catalog, which translates them correctly.
INVALID_PRICE_MESSAGE = 'Introduzca un número entero válido.'


class MembershipSerializer(serializers.ModelSerializer):
    """Write rules for a plan; the audit fields are read-only (S2/S6)."""

    class Meta:
        model = Membership
        fields = (
            'id',
            'name',
            'duration_days',
            'price_cop',
            'description',
            'is_enabled',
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
        extra_kwargs = {
            # S3: DRF's automatic UniqueValidator compares the submitted string
            # before validate_name() normalizes it, so it would reject nothing on
            # "  mensual " next to a stored "Mensual". The comparison over the
            # normalized value happens in validate() instead.
            'name': {'validators': []},
            # S2: the only key DRF's ``es`` catalog leaves in English here.
            'price_cop': {'error_messages': {'invalid': INVALID_PRICE_MESSAGE}},
        }

    def validate_name(self, value):
        return normalize_plan_name(value)

    def validate(self, attrs):
        # S3: field validators ran first, so attrs['name'] is already the
        # normalized value and the lookup compares stored normalized names.
        name = attrs.get('name')
        if name is not None and self._name_is_taken(name):
            raise serializers.ValidationError({'name': [DUPLICATE_NAME_MESSAGE]})
        return attrs

    def _name_is_taken(self, name):
        stored = Membership.objects.filter(name=name)
        if self.instance is not None:
            stored = stored.exclude(pk=self.instance.pk)
        return stored.exists()

    def create(self, validated_data):
        actor = self.request_actor()
        if actor is not None:
            validated_data.setdefault('created_by', actor)
            validated_data.setdefault('updated_by', actor)
        return self._save(
            super().create, validated_data, attempted_name=validated_data.get('name')
        )

    def update(self, instance, validated_data):
        actor = self.request_actor()
        if actor is not None:
            validated_data['updated_by'] = actor
        return self._save(
            super().update,
            instance,
            validated_data,
            attempted_name=validated_data.get('name', instance.name),
        )

    def _save(self, write, *args, attempted_name):
        """The unique index answers a Spanish field error, never an error page.

        Only a real collision on ``name`` is a duplicate: the attempted name is
        the validated one, and after the savepoint rolls back the check asks the
        table whether another row already holds it. Any other integrity failure
        (a NOT NULL, for instance) is re-raised as itself instead of being
        mislabelled as a duplicate name. The savepoint keeps the surrounding
        transaction usable after the IntegrityError.
        """
        try:
            with transaction.atomic():
                return write(*args)
        except IntegrityError as error:
            if attempted_name is None or not self._name_is_taken(attempted_name):
                raise
            raise serializers.ValidationError(
                {'name': [DUPLICATE_NAME_MESSAGE]}
            ) from error

    def request_actor(self):
        request = self.context.get('request')
        if request is None or not request.user.is_authenticated:
            return None
        return request.user
