"""Memberships resource API (issue #6, T2 and T3: S1, S4, S5, S7, S8).

RoleRequired from accounts is the only permission layer: the admin writes and
reception reads; the profesor role declares nothing for this resource, so it
gets the same 404 as a missing plan (S1). The listing is the whole catalog —
disabled plans included — ordered by name, without pagination or search (S8).
Editing a plan, changing its status even while disabled (S5) and disabling it
(S4) are plain field writes: the catalog is never the record of what was
charged (S11). The admin hard-deletes a plan that was never assigned (S7):
with no assignment table yet nothing can have been assigned, so the delete
has no guard to run and the "already assigned" rejection belongs to the
assignment slice.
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
    # S7: the admin hard-deletes a plan that was never assigned.
    http_method_names = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options']

    def get_object(self):
        # S1: a missing plan and a role denial must return the same 404.
        try:
            return super().get_object()
        except Http404:
            raise NotFound(RoleRequired.message) from None
