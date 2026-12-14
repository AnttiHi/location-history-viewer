"""Save what the parsers here make of the web app's test files, to compare its own parsers with.

Run from the repository root after adding test files:
    pip install fitdecode
    python loader/save_expected.py
"""
import datetime
import json
import sys
import types
from pathlib import Path

# Only the parsers are used, so the packages for the database are not needed.
for name in ("psycopg2", "psycopg2.extras", "dotenv"):
    sys.modules[name] = types.ModuleType(name)
sys.modules["psycopg2.extras"].execute_values = None
sys.modules["dotenv"].load_dotenv = None

from load_data import MALFORMED_ERRORS, is_activity_file, parse_activity_file  # noqa: E402

FIXTURES = Path("web/src/data/local/fixtures")


def to_milliseconds(timestamp):
    return round(timestamp.replace(tzinfo=datetime.timezone.utc).timestamp() * 1000)


def expected_points(path):
    """The points of a file as [lat, lng, time, type, activity id], or what is wrong with it."""
    try:
        points = parse_activity_file(path.name, path.read_bytes())
        if points is None:
            return "unknown format"
        return [
            [lat, lng, to_milliseconds(timestamp), activity_type, activity_id]
            for lat, lng, timestamp, activity_type, activity_id, _ in points
        ]
    except MALFORMED_ERRORS:
        return "broken"


expected = {
    path.name: expected_points(path)
    for path in sorted(FIXTURES.iterdir())
    if is_activity_file(path.name)
}
(FIXTURES.parent / "expected.json").write_text(
    json.dumps(expected, indent=1) + "\n", encoding="utf-8", newline="\n"
)
