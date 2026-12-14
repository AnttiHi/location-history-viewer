"""Save what the parsers here make of the web app's test files, to compare its own parsers with.

Run from the repository root after adding test files: python loader/save_expected.py
"""
import datetime
import json
import sys
import types
from pathlib import Path

# Only the parsers are used, so the packages for the database and FIT files are not needed.
for name in ("fitdecode", "psycopg2", "psycopg2.extras", "dotenv"):
    sys.modules[name] = types.ModuleType(name)
sys.modules["fitdecode"].FitError = ValueError
sys.modules["psycopg2.extras"].execute_values = None
sys.modules["dotenv"].load_dotenv = None

from load_data import MALFORMED_ERRORS, parse_activity_file  # noqa: E402

FIXTURES = Path("web/src/data/local/fixtures")


def to_milliseconds(timestamp):
    return round(timestamp.replace(tzinfo=datetime.timezone.utc).timestamp() * 1000)


def expected_points(path):
    """The points of a file as [lat, lng, time, type, activity id], or None if it is broken."""
    try:
        return [
            [lat, lng, to_milliseconds(timestamp), activity_type, activity_id]
            for lat, lng, timestamp, activity_type, activity_id, _ in parse_activity_file(
                path.name, path.read_bytes()
            )
        ]
    except MALFORMED_ERRORS:
        return None


expected = {path.name: expected_points(path) for path in sorted(FIXTURES.glob("*.tcx"))}
(FIXTURES / "expected.json").write_text(
    json.dumps(expected, indent=1) + "\n", encoding="utf-8", newline="\n"
)
