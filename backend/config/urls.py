"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
"""
from django.contrib import admin
from django.urls import include, path, re_path
from rest_framework.routers import DefaultRouter

from apps.members.views import MemberViewSet
from apps.memberships.views import MembershipViewSet
from config import views

members_router = DefaultRouter()
members_router.register('members', MemberViewSet, basename='member')

memberships_router = DefaultRouter()
memberships_router.register('memberships', MembershipViewSet, basename='membership')

urlpatterns = [
    path('admin/', admin.site.urls),
    # Issue #4: session endpoints (login/logout/csrf cookie, /api/me/) and,
    # from T3 on, the role-enforced resource APIs live under /api/.
    path('api/', include('apps.accounts.urls')),
    # Issue #5, T6: members resource API under the same /api/ prefix.
    path('api/', include(members_router.urls)),
    # Issue #6, T2: memberships resource API under the same /api/ prefix.
    path('api/', include(memberships_router.urls)),
    # D3 (issue #3): the SPA catch-all must stay LAST. Fase 1 API routes
    # (e.g. path('api/', include(...))) will be inserted above it.
    re_path(r'^', views.spa, name='spa'),
]
