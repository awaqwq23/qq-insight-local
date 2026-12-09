"""Build only synthetic NTQQ plaintext fixtures; no application imports needed."""
import sqlite3
import sys
from pathlib import Path


def varint(value):
    result = bytearray()
    while value > 127:
        result.append((value & 127) | 128)
        value >>= 7
    result.append(value)
    return bytes(result)


def field(number, payload):
    return varint((number << 3) | 2) + varint(len(payload)) + payload


root = Path(sys.argv[1])
for generation in (1, 2):
    target = root / f"source-{generation}" / "99887766" / "nt_qq" / "nt_db"
    target.mkdir(parents=True)
    with sqlite3.connect(target / "nt_msg.db") as db:
        for table in ("c2c_msg_table", "group_msg_table"):
            db.execute(f'CREATE TABLE {table}("40001", "40011", "40012", "40013", "40020", "40021", "40030", "40033", "40050", "40800", "40090", "40093")')
        body = field(40800, field(45101, f"PORTABLE_SYNTHETIC_GENERATION_{generation}".encode()))
        db.execute('INSERT INTO c2c_msg_table VALUES(?,2,0,0,"synthetic","peer",123456,123456,?,?,NULL,"Synthetic")',
                   (generation, 1700000000 + generation, body))
