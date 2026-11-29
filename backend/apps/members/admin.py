"""Django admin for members (issue #5, slice 1).

Staff normally manages members through the SPA; the admin list is a small
read-oriented view, with audit columns kept read-only.
"""

from django.contrib import admin, messages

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
    # S25/S32: a plain admin save must never flip the state silently.
    readonly_fields = (
        'created_by',
        'created_at',
        'updated_by',
        'updated_at',
        'is_active',
    )
    actions = ('deactivate_members',)

    @admin.action(description='Deactivate selected members')
    def deactivate_members(self, request, queryset):
        """Route admin bajas through the model method with the actor (S25)."""
        count = 0
        for member in queryset:
            if member.is_active:
                member.deactivate(request.user)
                count += 1
        self.message_user(
            request,
            f'Deactivated {count} member(s).',
            level=messages.SUCCESS,
        )
