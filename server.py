from __future__ import annotations

import json
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

APP_DIR = Path(__file__).resolve().parent
DATA_FILE = APP_DIR / "data.json"
PORT = 8000
HOST = "0.0.0.0"


def today_key() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def default_beds() -> list[dict]:
    return [
        {
            "id": str(uuid4()),
            "number": number,
            "row": ((number - 1) // 6) + 1,
            "sales": [],
        }
        for number in range(1, 25)
    ]


def normalize_sale(sale: dict) -> dict:
    return {
        "id": sale.get("id") or str(uuid4()),
        "amount": float(sale.get("amount") or sale.get("price") or 0),
        "paidAt": sale.get("paidAt") or datetime.now().isoformat(),
        "releasedAt": sale.get("releasedAt"),
    }


def normalize_bed(bed: dict) -> dict:
    number = int(bed.get("number") or 0)
    sales = bed.get("sales")
    if not isinstance(sales, list):
        sales = []

    return {
        "id": bed.get("id") or str(uuid4()),
        "number": number,
        "row": int(bed.get("row") or (((number - 1) // 6) + 1)),
        "sales": [normalize_sale(sale) for sale in sales],
    }


def read_data() -> dict:
    if not DATA_FILE.exists():
        data = create_store()
        write_data(data)
        return data

    try:
        data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        data = create_store()

    data = normalize_store(data)
    write_data(data)
    return data


def create_store() -> dict:
    today = today_key()
    return {"currentDate": today, "days": {today: default_beds()}}


def normalize_store(data: dict) -> dict:
    today = today_key()

    # Migrate the older single-day shape: {"date": "...", "beds": [...]}
    if "days" not in data:
        date = data.get("date") or today
        beds = data.get("beds") if isinstance(data.get("beds"), list) else default_beds()
        data = {"currentDate": date, "days": {date: [normalize_bed(bed) for bed in beds]}}

    days = data.get("days")
    if not isinstance(days, dict):
        days = {}

    normalized_days = {}
    for date, beds in days.items():
        if not isinstance(beds, list):
            beds = default_beds()
        normalized_days[date] = [normalize_bed(bed) for bed in beds]

    if today not in normalized_days:
        normalized_days[today] = default_beds()

    return {"currentDate": today, "days": normalized_days}


def get_beds_for_date(date: str | None = None) -> list[dict]:
    data = read_data()
    return data["days"].get(date or data["currentDate"], default_beds())


def get_dates() -> list[str]:
    data = read_data()
    return sorted(data["days"].keys(), reverse=True)


def write_data(data: dict) -> None:
    DATA_FILE.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


class SezlongHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(APP_DIR), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/api/beds":
            data = read_data()
            self.send_json({"date": data["currentDate"], "beds": data["days"][data["currentDate"]]})
            return
        if path == "/api/report":
            params = parse_qs(parsed.query)
            date = params.get("date", [today_key()])[0]
            self.send_json({"date": date, "beds": get_beds_for_date(date), "dates": get_dates()})
            return
        if path == "/api/dates":
            self.send_json({"dates": get_dates(), "currentDate": today_key()})
            return
        super().do_GET()

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        if path != "/api/beds":
            self.send_error(404)
            return

        length = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(length)
        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError:
            self.send_error(400, "Invalid JSON")
            return

        beds = payload.get("beds") if isinstance(payload, dict) else payload
        if not isinstance(beds, list):
            self.send_error(400, "Expected beds list")
            return

        data = read_data()
        data["currentDate"] = today_key()
        data["days"][today_key()] = [normalize_bed(bed) for bed in beds]
        write_data(data)
        self.send_json({"date": data["currentDate"], "beds": data["days"][data["currentDate"]]})

    def send_json(self, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), SezlongHandler)
    print(f"Sezlong Takip running at http://127.0.0.1:{PORT}/")
    server.serve_forever()
