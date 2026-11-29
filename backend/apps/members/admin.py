"""Django admin for members (issue #5, slice 1).

Staff normally manages members through the SPA; the admin list is a small
read-oriented view, with audit columns kept read-only.
"""

from django.contrib import admin

from apps.members.models import Member


@admin.register(Member)
class MemberAdmin(admin.ModelAdmin):
    list_display = (
        'first_name',
        'last_name',
        'document_type',
        'document_number',
        'phone',
        'is_active',
    )
    list_filter = ('is_active', 'document_type')
    search_fields = ('first_name', 'last_name', 'document_number')
    readonly_fields = ('created_by', 'created_at', 'updated_by', 'updated_at')
