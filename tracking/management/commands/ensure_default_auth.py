from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Create default SQLite-backed Django users and authorization groups."

    def handle(self, *args, **options):
        User = get_user_model()
        admin_group, _ = Group.objects.get_or_create(name="admin")
        release_group, _ = Group.objects.get_or_create(name="release")

        admin, created_admin = User.objects.get_or_create(
            username="admin",
            defaults={
                "is_staff": True,
                "is_superuser": True,
                "is_active": True,
            },
        )
        if created_admin:
            admin.set_password("1234")
        admin.is_staff = True
        admin.is_superuser = True
        admin.is_active = True
        admin.save()
        admin.groups.add(admin_group)

        release, created_release = User.objects.get_or_create(
            username="user",
            defaults={
                "is_staff": False,
                "is_superuser": False,
                "is_active": True,
            },
        )
        if created_release:
            release.set_password("1892")
        release.is_staff = False
        release.is_superuser = False
        release.is_active = True
        release.save()
        release.groups.add(release_group)

        self.stdout.write(
            self.style.SUCCESS(
                "Default auth ready: admin/1234 and user/1892 are stored in SQLite."
            )
        )
