"""Members resource API (issue #5, T5-T6, T9).

RoleRequired from accounts is the only permission layer: safe methods are
readable by admin, recepcion and profesor; writes are limited to admin and
recepcion, so a profesor gets the same 404 as a missing resource (S15/S24).
The list action adds normalized search and fixed-size pagination (S20/S29).
"""

import unicodedata

from django.http import FileResponse, Http404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from apps.accounts.permissions import RoleRequired
from apps.members.models import Member, normalize_document_number
from apps.members.photos import (
    MAX_UPLOAD_BYTES,
    PHOTO_REQUIRED_MESSAGE,
    UPLOAD_TOO_LARGE_MESSAGE,
    PhotoBusyError,
    PhotoError,
    process_photo,
    replace_member_photo,
)
from apps.members.serializers import MemberSerializer

SEARCH_PARAM = 'q'
PAGE_SIZE = 15


def normalize_search_text(value):
    """Fold accents and case for Python-side comparison (S20/S29)."""
    decomposed = unicodedata.normalize('NFD', value.strip())
    return ''.join(
        character for character in decomposed if not unicodedata.combining(character)
    ).casefold()


class MemberSearchPagination(PageNumberPagination):
    """Fixed 15 rows per page; DRF's default count/next/previous/results envelope."""

    page_size = PAGE_SIZE
    page_size_query_param = None


class MemberViewSet(viewsets.ModelViewSet):
    """CRUD plus logical deactivation; DELETE is not an endpoint (S4/S12)."""

    queryset = Member.objects.all()
    serializer_class = MemberSerializer
    permission_classes = [RoleRequired]
    pagination_class = MemberSearchPagination
    read_roles = ('admin', 'recepcion', 'profesor')
    write_roles = ('admin', 'recepcion')
    # S12/S25: deactivation is "PATCH is_active=false" through the model.
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        queryset = super().get_queryset()
        # Search is a list-only feature: detail/update routes must still find
        # their row without a ?q= parameter.
        if self.action != 'list':
            return queryset

        query = self.request.query_params.get(SEARCH_PARAM, '')
        name_needle = normalize_search_text(query)
        if not name_needle:
            # S20: an absent, empty or whitespace-only query is never the
            # whole list.
            return Member.objects.none()

        # S10/S29: document queries use the model's own separator-stripping
        # normalization; names are folded here because SQLite cannot compare
        # accents. Loading and sorting in Python is the accepted trade-off for
        # gym volume — no denormalized search column.
        document_needle = normalize_document_number(query).casefold()
        matches = []
        for member in queryset:
            document = normalize_document_number(member.document_number).casefold()
            if (
                name_needle in normalize_search_text(member.first_name)
                or name_needle in normalize_search_text(member.last_name)
                or (document_needle and document_needle in document)
            ):
                matches.append(member)
        matches.sort(
            key=lambda member: (
                normalize_search_text(member.last_name),
                normalize_search_text(member.first_name),
                normalize_document_number(member.document_number),
                member.pk,
            )
        )
        return matches

    def get_object(self):
        # S24: a missing member and a role denial must return the same 404.
        try:
            return super().get_object()
        except Http404:
            raise NotFound(RoleRequired.message) from None

    @action(detail=True, methods=['get', 'post'], url_path='photo')
    def photo(self, request, pk=None):
        """Authenticated download / role-gated upload for one photo (S21/S24)."""
        member = self.get_object()
        if request.method == 'GET':
            if not member.photo:
                raise NotFound(RoleRequired.message)
            return FileResponse(member.photo.open('rb'), content_type='image/jpeg')

        upload = request.FILES.get('photo')
        if upload is None:
            raise ValidationError({'photo': [PHOTO_REQUIRED_MESSAGE]})
        if upload.size > MAX_UPLOAD_BYTES:
            raise ValidationError({'photo': [UPLOAD_TOO_LARGE_MESSAGE]})
        try:
            encoded = process_photo(upload.read(), member_id=member.pk)
        except PhotoBusyError as exc:
            # S2: keep the keyed photo error shape the SPA parses, with a
            # different status because no slot became available in time.
            error = ValidationError({'photo': [str(exc)]})
            error.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
            raise error from exc
        except PhotoError as exc:
            raise ValidationError({'photo': [str(exc)]}) from exc

        replace_member_photo(member, encoded, request.user)
        return Response(self.get_serializer(member).data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        body = dict(serializer.data)
        if getattr(serializer, 'warnings', None):
            body['warnings'] = serializer.warnings
        headers = self.get_success_headers(serializer.data)
        return Response(body, status=status.HTTP_201_CREATED, headers=headers)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        body = dict(serializer.data)
        if getattr(serializer, 'warnings', None):
            body['warnings'] = serializer.warnings
        return Response(body)
