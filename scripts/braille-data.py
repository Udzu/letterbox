"""Write src/format/braille.js: the Format page's Unified English Braille (uncontracted) cells for each
character other than the basic letters and digits, from liblouis's UEB grade 1 table (en-ueb-g1.ctb).

usage: python3 scripts/braille-data.py
Needs liblouis and its Python bindings (Debian/Ubuntu: apt install python3-louis).

Each character is translated on its own, and kept if liblouis knows it. Letters are kept in lower case only
(capitals are the capital sign and the small letter, which the page works out with the rest of the rules,
but for the few in CAPITALS).
"""

import json
import sys
import unicodedata
from pathlib import Path

import louis

OUT = Path(__file__).parent.parent / "src" / "format" / "braille.js"
TABLE = ["en-ueb-g1.ctb"]
RANGES = [(0x21, 0x7E), (0xA1, 0x24F), (0x370, 0x3FF), (0x2010, 0x205E), (0x2070, 0x209C), (0x20A0, 0x20C0),
          (0x2100, 0x218B), (0x2190, 0x21FF), (0x2200, 0x22FF)]


def braille(text):
    return louis.translateString(TABLE, text, mode=louis.dotsIO | louis.ucBrl)


def main():
    cells = {}
    for start, end in RANGES:
        for cp in range(start, end + 1):
            ch = chr(cp)
            category = unicodedata.category(ch)
            if (ch.isascii() and ch.isalnum()) or category.startswith(("C", "Z", "M")) or ch != unicodedata.normalize("NFC", ch):
                continue
            if category == "Lu" and len(ch.lower()) == 1 and ch.lower() != ch:
                continue  # (capitals are the capital sign and the small letter)
            out = braille(ch)
            # (liblouis writes characters it doesn't know as an escape, with 8-dot cells)
            if out and all("⠀" <= c <= "⠿" for c in out) and not out.startswith("⠄⠄⠄"):
                cells[ch] = out
    # the capitals that aren't the capital sign and the small letter (the ligatures, Æ as ⠠⠁⠠⠘⠖⠑)
    capitals = {}
    for ch, out in cells.items():
        upper = ch.upper()
        if unicodedata.category(ch) == "Ll" and len(upper) == 1 and upper != ch and braille(upper) != "⠠" + out:
            capitals[upper] = braille(upper)
    body = json.dumps(cells, ensure_ascii=False, separators=(",", ":"))
    OUT.write_text("// Written by scripts/braille-data.py from liblouis's en-ueb-g1.ctb: the Unified English Braille for each\n"
                   "// character other than the basic letters and digits (letters in lower case only).\n"
                   f"export const BRAILLE = {body};\n\n"
                   "// the capitals that aren't the capital sign and the small letter\n"
                   f"export const CAPITALS = {json.dumps(capitals, ensure_ascii=False, separators=(',', ':'))};\n")
    print(f"Wrote {OUT} ({len(cells)} characters)", file=sys.stderr)


main()
