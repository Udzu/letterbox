"""Write src/tidy/bases.js: for Remove all accents on the Tidy page, each letter named "X WITH Y" (that
Unicode doesn't already split into X and an accent) and the letter X, when there is one: ł → l, ғ → г.

usage: python3 scripts/tidy-bases.py DIR
DIR is where UnicodeData.txt is (it's downloaded there if it isn't).
"""

import json
import sys
import urllib.request
from pathlib import Path

VERSION = "18.0.0"
URL = f"https://www.unicode.org/Public/{VERSION}/ucd/UnicodeData.txt"
OUT = Path(__file__).parent.parent / "src" / "tidy" / "bases.js"


def main():
    path = Path(sys.argv[1]) / "UnicodeData.txt"
    if not path.exists():
        print(f"downloading {URL}", file=sys.stderr)
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(URL) as response:
            path.write_bytes(response.read())
    letters = {}  # name → (character, canonical decomposition?)
    for line in path.read_text().splitlines():
        cp, name, category, _, _, decomposition, *_ = line.split(";")
        if category.startswith("L") and not name.startswith("<"):
            letters[name] = (chr(int(cp, 16)), decomposition != "" and not decomposition.startswith("<"))
    bases = {}
    for name, (char, decomposes) in letters.items():
        base = name.split(" WITH ")[0]
        if base != name and not decomposes and base in letters:
            bases[char] = letters[base][0]
    body = json.dumps(bases, ensure_ascii=False, separators=(",", ":"))
    OUT.write_text(
        f"// Written by scripts/tidy-bases.py from Unicode {VERSION}: each letter named \"X WITH Y\" (that doesn't\n"
        "// decompose) and the letter X.\n"
        f"export const BASES = {body};\n"
    )
    print(f"Wrote {OUT} ({len(bases)} letters)", file=sys.stderr)


main()
