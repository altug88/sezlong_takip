import uuid

from django.db import models


class Day(models.Model):
    date = models.DateField(unique=True)

    class Meta:
        ordering = ["-date"]

    def __str__(self) -> str:
        return self.date.isoformat()


class Bed(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    day = models.ForeignKey(Day, related_name="beds", on_delete=models.CASCADE)
    number = models.PositiveIntegerField()
    row = models.PositiveIntegerField()

    class Meta:
        ordering = ["number"]
        constraints = [
            models.UniqueConstraint(fields=["day", "number"], name="unique_bed_number_per_day"),
        ]

    def __str__(self) -> str:
        return f"{self.day} #{self.number}"


class Sale(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bed = models.ForeignKey(Bed, related_name="sales", on_delete=models.CASCADE)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    paid_at = models.DateTimeField()
    released_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["paid_at", "id"]

    def __str__(self) -> str:
        return f"{self.bed} {self.amount}"
