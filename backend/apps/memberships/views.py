"""Memberships resource API (issue #6, T2: S1, S4, S5, S8).

RoleRequired from accounts is the only permission layer: the admin writes and
reception reads; the profesor role declares nothing for this resource, so it
gets the same 404 as a missing plan (S1). The listing is the whole catalog —
disabled plans included — ordered by name, without pagination or search (S8).
Editing a plan, changing its status even while disabled (S5) and disabling it
(S4) are plain field writes: the catalog is never the record of what was
charged (S11). Hard delete belongs to T3, so DELETE is not an endpoint yet.
"""

from django.http import Http404
from rest_framework import viewsets
from rest_framework.exceptions import NotFound

from apps.accounts.permissions import RoleRequired
from apps.memberships.models import Membership
from apps.memberships.serializers import MembershipSerializer


class MembershipViewSet(viewsets.ModelViewSet):
    """The plan catalog: admin writes, reception reads (S1)."""

    queryset = Membership.objects.order_by('name')
    serializer_class = MembershipSerializer
    permission_classes = [RoleRequired]
    read_roles = ('admin', 'recepcion')
    write_roles = ('admin',)
    # S8: no pagination and no search; the SPA lists the whole catalog.
    pagination_class = None
    # S7 (hard delete) belongs to T3: without DELETE no plan row is ever lost.
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_object(self):
        # S1: a missing plan and a role denial must return the same 404.
        try:
            return super().get_object()
        except Http404:
            raise NotFound(RoleRequired.message) from None
