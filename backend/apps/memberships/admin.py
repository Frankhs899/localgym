"""Django admin for the membership plan catalog (issue #6, slice 1).

Staff manages the catalog through the SPA; the admin keeps a small list view
with the audit columns read-only, like the members admin.
"""

from django.contrib import admin

from apps.memberships.models import Membership


@admin.register(Membership)
class MembershipAdmin(admin.ModelAdmin):
    list_display = ('name', 'duration_days', 'price_cop', 'is_enabled')
    list_filter = ('is_enabled',)
    search_fields = ('name',)
    readonly_fields = ('created_by', 'created_at', 'updated_by', 'updated_at')
