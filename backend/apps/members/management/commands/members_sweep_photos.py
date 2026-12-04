"""Collect unreferenced member photos: the only owner of file deletion (S3)."""

import time
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.members.models import Member, member_photo_path

# member_photo_path is the single source of the photo storage prefix.
PHOTO_DIRECTORY = Path(member_photo_path(None, 'processed.jpg')).parent
GRACE_SECONDS = 10 * 60


class Command(BaseCommand):
    help = 'Elimina las fotos de socios que ya no estan referenciadas.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Muestra que archivos se eliminarian sin borrarlos.',
        )
        parser.add_argument(
            '--all',
            action='store_true',
            help='Incluye archivos modificados en los ultimos 10 minutos.',
        )

    def handle(self, *args, **options):
        photo_dir = Path(settings.MEDIA_ROOT) / PHOTO_DIRECTORY
        if not photo_dir.is_dir():
            self.stdout.write(f'Carpeta de fotos no encontrada: {photo_dir}.')
            self.stdout.write('Archivos revisados: 0, eliminados: 0, conservados: 0.')
            return

        referenced = {name for name in Member.objects.values_list('photo', flat=True) if name}
        cutoff = time.time() - GRACE_SECONDS
        scanned = deleted = kept = 0
        for path in sorted(photo_dir.iterdir()):
            if not path.is_file():
                continue
            scanned += 1
            stored_name = f'{PHOTO_DIRECTORY.as_posix()}/{path.name}'
            if stored_name in referenced or path.name in referenced:
                kept += 1
                continue
            if not options['all'] and path.stat().st_mtime > cutoff:
                kept += 1
                continue
            if options['dry_run']:
                kept += 1
                self.stdout.write(f'Se eliminaria: {stored_name}')
            else:
                try:
                    path.unlink()
                except OSError:
                    kept += 1
                    self.stdout.write(f'No se pudo eliminar: {stored_name} (archivo en uso).')
                    continue
                deleted += 1
                self.stdout.write(f'Eliminado: {stored_name}')
        self.stdout.write(
            f'Archivos revisados: {scanned}, eliminados: {deleted}, conservados: {kept}.'
        )
