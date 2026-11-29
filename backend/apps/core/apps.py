from django.apps import AppConfig


class CoreConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'

    # The package is apps.core but the app label stays short, like accounts
    # and members (issue #4, L10a).
    name = 'apps.core'
    label = 'core'
