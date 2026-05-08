import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils.dateparse import parse_date

from tracking.models import Day
from tracking.views import create_beds_for_day, default_beds_payload, today_date


class Command(BaseCommand):
    help = "Import legacy data.json into the SQLite database."

    def add_arguments(self, parser):
        parser.add_argument(
            "path",
            nargs="?",
            default="data.json",
            help="Path to legacy data.json. Defaults to ./data.json.",
        )
        parser.add_argument(
            "--replace",
            action="store_true",
            help="Replace existing imported dates instead of skipping them.",
        )

    def handle(self, *args, **options):
        path = Path(options["path"])
        if not path.exists():
            raise CommandError(f"{path} does not exist")

        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise CommandError(f"Invalid JSON: {exc}") from exc

        days = data.get("days")
        if not isinstance(days, dict):
            date_key = data.get("date") or today_date().isoformat()
            beds = data.get("beds") if isinstance(data.get("beds"), list) else default_beds_payload()
            days = {date_key: beds}

        imported = 0
        skipped = 0
        with transaction.atomic():
            for date_key, beds in days.items():
                date = parse_date(str(date_key))
                if not date:
                    skipped += 1
                    continue

                day, created = Day.objects.get_or_create(date=date)
                if not created and not options["replace"]:
                    skipped += 1
                    continue

                day.beds.all().delete()
                create_beds_for_day(day, beds if isinstance(beds, list) else default_beds_payload())
                imported += 1

        self.stdout.write(self.style.SUCCESS(f"Imported {imported} day(s), skipped {skipped}."))
