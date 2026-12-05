"""Collect unreferenced member photos: the only owner of file deletion (S3)."""

import time
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import DatabaseError

from apps.members.models import Member, member_photo_path
from apps.members.photos import upload_is_in_flight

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

        referenced_count = Member.objects.exclude(photo='').count()
        self.stdout.write(
            f'Revisando fotos en {photo_dir}, '
            f'referenciadas: {referenced_count}.'
        )

        cutoff = time.time() - GRACE_SECONDS
        scanned = deleted = kept = 0
        for path in sorted(photo_dir.iterdir()):
            if not path.is_file():
                continue
            scanned += 1
            stored_name = f'{PHOTO_DIRECTORY.as_posix()}/{path.name}'
            if upload_is_in_flight(stored_name):
                kept += 1
                continue
            # Ask the row for each file: an upload may commit its reference
            # after this command started but before the sweep reaches it (S1).
            try:
                referenced = Member.objects.filter(
                    photo__in=(stored_name, path.name)
                ).exists()
            except DatabaseError:
                # A read outage must never delete or abort: keep this file,
                # report it once, and finish the run normally (S1).
                kept += 1
                self.stderr.write(
                    f'No se pudo leer la referencia de {stored_name}; archivo conservado.'
                )
                continue
            if referenced:
                kept += 1
                continue
            try:
                mtime = path.stat().st_mtime
            except OSError:
                # Another process or the operator may remove the file
                # between iterdir() and here: skip it, keep sweeping (S2).
                continue
            if not options['all'] and mtime > cutoff:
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
