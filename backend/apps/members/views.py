"""Members resource API (issue #5, T5-T6).

RoleRequired from accounts is the only permission layer: safe methods are
readable by admin, recepcion and profesor; writes are limited to admin and
recepcion, so a profesor gets the same 404 as a missing resource (S15/S24).
"""

from django.http import Http404
from rest_framework import status, viewsets
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from apps.accounts.permissions import RoleRequired
from apps.members.models import Member
from apps.members.serializers import MemberSerializer


class MemberViewSet(viewsets.ModelViewSet):
    """CRUD plus logical deactivation; DELETE is not an endpoint (S4/S12)."""

    queryset = Member.objects.all()
    serializer_class = MemberSerializer
    permission_classes = [RoleRequired]
    read_roles = ('admin', 'recepcion', 'profesor')
    write_roles = ('admin', 'recepcion')
    # S12/S25: deactivation is "PATCH is_active=false" through the model.
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_object(self):
        # S24: a missing member and a role denial must return the same 404.
        try:
            return super().get_object()
        except Http404:
            raise NotFound(RoleRequired.message) from None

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
