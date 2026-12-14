"""Write the FIT files that the web app's tests read. They are binary, so this shows what is in them.

Run from the repository root: python loader/make_fit_files.py
"""
import struct
from pathlib import Path

FIXTURES = Path("web/src/data/local/fixtures")
FIT_EPOCH = 631065600
START = 1717232400 - FIT_EPOCH  # 2024-06-01T09:00:00Z
RECORD, SESSION, LAP, SPORT, TIMESTAMP = 20, 18, 19, 12, 253
# Name -> (type in the file, how struct writes it)
TYPES = {"u8": (0x02, "B"), "u16": (0x84, "H"), "u32": (0x86, "I"), "s32": (0x85, "i"), "enum": (0x00, "B"), "text": (0x07, "6s")}
MISSING = {"u8": 0xFF, "u16": 0xFFFF, "s32": 0x7FFFFFFF}


def semicircles(degrees):
    return round(degrees * 2**31 / 180)


def define(local, number, fields, big_endian=False, developer_sizes=()):
    data = bytes([0x40 | (0x20 if developer_sizes else 0) | local, 0, int(big_endian)])
    data += struct.pack(">H" if big_endian else "<H", number) + bytes([len(fields)])
    for field, kind in fields:
        code, letter = TYPES[kind]
        data += bytes([field, struct.calcsize("<" + letter), code])
    if developer_sizes:
        data += bytes([len(developer_sizes)])
        for i, size in enumerate(developer_sizes):
            data += bytes([i, size, 0])
    return data


def message(header, fields, values, big_endian=False, extra=b""):
    letters = "".join(TYPES[kind][1] for _, kind in fields)
    return bytes([header]) + struct.pack((">" if big_endian else "<") + letters, *values) + extra


def crc(data):
    value = 0
    for byte in data:
        value ^= byte
        for _ in range(8):
            value = (value >> 1) ^ (0xA001 if value & 1 else 0)
    return value


def fit_file(body):
    header = struct.pack("<BBHI4s", 14, 0x20, 2100, len(body), b".FIT")
    data = header + struct.pack("<H", crc(header)) + body
    return data + struct.pack("<H", crc(data))


POINT = [(TIMESTAMP, "u32"), (0, "s32"), (1, "s32"), (2, "u16"), (3, "u8"), (4, "u8"), (5, "u32"), (6, "u16")]
LAP_FIELDS = [(2, "u32"), (7, "u32"), (8, "u32"), (9, "u32"), (11, "u16"), (15, "u8"), (16, "u8")]
SESSION_FIELDS = [(2, "u32"), (5, "enum"), (8, "u32"), (9, "u32"), (11, "u16"), (16, "u8"), (17, "u8")]


def point(second, lat, lng, *workout):
    place = [MISSING["s32"]] * 2 if lat is None else [semicircles(lat), semicircles(lng)]
    return message(0, POINT, [START + second, *place, *workout])


# A ride with every field. The sport is written last, as many devices do.
ride = fit_file(
    define(0, RECORD, POINT)
    + point(0, None, None, MISSING["u16"], 90, 0, 0, 0)
    + point(5, 60.2, 24.8, (12 + 500) * 5, 100, 80, 1000, 5250)
    + point(10, 60.2001, 24.8001, (13 + 500) * 5, MISSING["u8"], MISSING["u8"], 2050, MISSING["u16"])
    + point(15, -33.8, -151.2, (14 + 500) * 5, 120, 82, 3000, 5000)
    + define(1, LAP, LAP_FIELDS)
    + message(1, LAP_FIELDS, [START, 12000, 10000, 2000, 5, 110, 130])
    + message(1, LAP_FIELDS, [START + 12, 8000, 8000, 1000, 3, 120, 125])
    + define(2, SESSION, SESSION_FIELDS)
    + message(2, SESSION_FIELDS, [START, 2, 18000, 3010, 9, 114, 130])
)

# Short times, the other byte order, a text, a field made up by an app, and the larger altitude and speed.
SHORT = [(0, "s32"), (1, "s32"), (78, "u32"), (73, "u32")]
LONG = [(TIMESTAMP, "u32"), (200, "text"), *SHORT]
SPORT_FIELDS = [(0, "enum")]
place = [semicircles(61.5), semicircles(23.75), (100 + 500) * 5, 70000]
unusual = fit_file(
    define(3, SPORT, SPORT_FIELDS)
    + message(3, SPORT_FIELDS, [13])
    + define(0, RECORD, LONG, big_endian=True, developer_sizes=(3,))
    + message(0, LONG, [START + 30, b"hello", *place], big_endian=True, extra=b"abc")
    + define(1, RECORD, SHORT)
    + b"".join(
        message(0x80 | (1 << 5) | ((START + second) & 31), SHORT, place) for second in (31, 40, 65)
    )
)

# Indoor training has no positions, and settings have no records at all.
indoor = fit_file(define(0, RECORD, POINT) + point(0, None, None, MISSING["u16"], 90, 0, 0, 0))
settings = fit_file(define(3, SPORT, SPORT_FIELDS) + message(3, SPORT_FIELDS, [1]))

for name, data in {
    "ride.fit": ride,
    "unusual.fit": unusual,
    "two-parts.fit": ride + unusual,
    "wrong-checksum.fit": ride[:-2] + bytes(2),
    "indoor.fit": indoor,
    "settings.fit": settings,
    "cut-off.fit": ride[:150],
}.items():
    (FIXTURES / name).write_bytes(data)
