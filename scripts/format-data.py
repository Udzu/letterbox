"""Write src/format/forms.js: the Format page's character mappings, from the Unicode data.

usage: python3 scripts/format-data.py DIR
DIR is where UnicodeData.txt and BidiMirroring.txt are (they're downloaded there if they aren't).

Each mapping takes a character to its form in a style, and only to a true form of it (never to a
lookalike, or to a form of the other case):
- superscript: characters that decompose as <super> another (ᵃ is a superscript a), and modifier letters
  named for a letter without decomposing (ᵎ, MODIFIER LETTER SMALL TURNED I, for ᴉ), and a few raised
  punctuation marks (ꜝ ˸)
- subscript: characters that decompose as <sub> another, and the low asterisk ⁎
- small capitals: letters named SMALL CAPITAL X, for the small letter (or ligature) X (ᴀ for a), and x as
  itself (it has none, looking the same)
- mathematical styles (serifBold, sansBoldItalic, script, …): characters named MATHEMATICAL <style> …
  that decompose as <font> another, and the letterlike symbols that fill the gaps in them (ℎ, ℬ, ℭ, ℂ, …)
- full-width: characters that decompose as <wide> another (Ａ, and the ideographic space for the space)
- enclosed styles (circled, circledNegative, parenthesized, squared, squaredNegative):
  characters that decompose as <circle>, <square> or (parenthesized) <compat> ( … ) another (Hangul jamo
  sequences counting as their syllable, and Hangul jamo as the compatibility jamo people type too), or are
  named NEGATIVE CIRCLED … and so on for one; and the circled and squared operators (⊕ ⊞ …)
Numbers with a form of their own (⑫, ㊿) go in NUMBERS, by style. And MIRRORS has each character with a
mirror image of its own (( and ), ≤ and ≥), from BidiMirroring.txt (but not the "best fit" ones).
The hyphen-minus counts as a minus sign (⁻, ₋, ⊖), and * and / as the asterisk and division operators (⊛, ⊘).
"""

import json
import unicodedata
import sys
import urllib.request
from pathlib import Path

VERSION = "18.0.0"
URL = f"https://www.unicode.org/Public/{VERSION}/ucd/"
OUT = Path(__file__).parent.parent / "src" / "format" / "forms.js"

# superscripts that decompose to a character they aren't the form of: the ordinal indicators (ª º, which
# are raised but underlined in many fonts), and ᵌ (named for the turned open e ᴈ, but decomposing to ɜ)
NOT_SUPERSCRIPTS = {"ª", "º", "ᵌ"}
# small capitals that Unicode doesn't encode, as they look the same as the small letter
SAME_SMALL_CAPITALS = {"x"}
# small capitals named otherwise than their small letter (BARRED rather than WITH STROKE)
OTHER_SMALL_CAPITALS = {"ƀ": "ᴃ"}
# raised punctuation marks that don't decompose (but not the raised comma and dot ⸴ ⸳, too low to pass as
# superscripts)
RAISED = {"!": "ꜝ", "¡": "ꜞ", ":": "˸"}
# and a lowered one
LOWERED = {"*": "⁎"}


# the mathematical styles, by their names in Unicode (longest first, so that BOLD ITALIC isn't taken as BOLD)
MATHS = {
    "SANS-SERIF BOLD ITALIC": "sansBoldItalic", "SANS-SERIF BOLD": "sansBold", "SANS-SERIF ITALIC": "sansItalic",
    "SANS-SERIF": "sans", "BOLD ITALIC": "serifBoldItalic", "BOLD SCRIPT": "scriptBold", "BOLD FRAKTUR": "frakturBold",
    "BOLD": "serifBold", "ITALIC": "serifItalic", "SCRIPT": "script", "FRAKTUR": "fraktur", "DOUBLE-STRUCK": "doubleStruck",
    "MONOSPACE": "monospace",
}
# the letterlike symbols in the mathematical styles, by the start of their names (but not the double-struck
# italic ones, ⅅ ⅆ ⅇ ⅈ ⅉ, a style of its own; nor ℓ, ℹ and ⅀, which aren't the forms the styles use)
LETTERLIKE = {"SCRIPT ": "script", "BLACK-LETTER ": "fraktur", "DOUBLE-STRUCK ": "doubleStruck", "PLANCK CONSTANT": "serifItalic"}
NOT_LETTERLIKE = {"\u2113", "\u2139", "\u2140", "\u210f"}


# the enclosed styles named by a prefix (rather than a decomposition), and the number words in their names
NAMED = {"NEGATIVE CIRCLED ": "circledNegative", "DINGBAT NEGATIVE CIRCLED ": "circledNegative",
         "NEGATIVE SQUARED ": "squaredNegative"}
NUMBER_WORDS = ["ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN", "TWELVE",
                "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN", "TWENTY"]
# the circled and squared operators, which don't decompose
OPERATORS = {
    "circled": "+⊕ −⊖ ×⊗ ∕⊘ ⋅⊙ ∘⊚ ∗⊛ =⊜ |⦶ ∥⦷ \\⦸ ⊥⦹ <⧀ >⧁ ÷⨸ •⦿ ◦⦾",
    "squared": "+⊞ −⊟ ×⊠ ⋅⊡ /⧄ \\⧅ *⧆ ∧⟎ ∨⟏",
}
# enclosed letters that neither decompose nor have a prefix of their own
LETTERS = {"squared": {"d": "\U0001f1a5"}}
# ASCII characters that stand for others
EQUIVALENTS = {"-": "\u2212", "*": "\u2217", "/": "\u2215"}


def fetch(path):
    if not path.exists():
        print(f"downloading {URL}{path.name}", file=sys.stderr)
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(URL + path.name) as response:
            path.write_bytes(response.read())
    return path.read_text()


def mirrors(path):
    pairs = {}
    for line in fetch(path).splitlines():
        if line and not line.startswith("#") and "[BEST FIT]" not in line:
            a, b = line.split("#")[0].split(";")
            pairs[chr(int(a, 16))] = chr(int(b, 16))
    return pairs


def load(path):
    rows = []
    for line in fetch(path).splitlines():
        cp, name, category, _, _, decomposition, *_ = line.split(";")
        if not name.startswith("<"):
            rows.append((chr(int(cp, 16)), name, category, decomposition))
    return rows


def add(mapping, base, form, what):
    if base in mapping and mapping[base] != form:
        sys.exit(f"two {what} forms of {base!r}: {mapping[base]!r} and {form!r}")
    mapping[base] = form


def main():
    rows = load(Path(sys.argv[1]) / "UnicodeData.txt")
    by_name = {name: char for char, name, _, _ in rows}
    superscript, subscript, small_capitals, full_width = {}, {}, {}, {}
    maths = {key: {} for key in MATHS.values()}
    enclosed = {key: {} for key in ("circled", "circledNegative", "parenthesized", "squared", "squaredNegative")}
    numbers = {key: {} for key in enclosed}
    # the Hangul compatibility jamo (ㄱ), for the jamo they stand for (ᄀ)
    compatibility = {chr(int(d.split()[1], 16)): char for char, _, _, d in rows if "\u3131" <= char <= "\u318e" and d.startswith("<compat>")}

    def enclose(style, base, char):
        base = unicodedata.normalize("NFC", base)  # (ᄀ ᅡ → 가)
        if base.isdigit() and len(base) > 1:
            add(numbers[style], base, char, style)
        elif len(base) == 1:
            add(enclosed[style], base, char, style)
            if base in compatibility:
                add(enclosed[style], compatibility[base], char, style)
    for char, name, category, decomposition in rows:
        tag, *parts = decomposition.split() or [""]
        if tag in ("<super>", "<sub>") and len(parts) == 1 and char not in NOT_SUPERSCRIPTS:
            base = chr(int(parts[0], 16))
            if tag == "<super>":
                add(superscript, base, char, "superscript")
            else:
                add(subscript, base, char, "subscript")
        elif not decomposition and name.startswith("MODIFIER LETTER ") and category == "Lm":
            # MODIFIER LETTER SMALL TURNED I → LATIN SMALL LETTER TURNED I
            rest = name.removeprefix("MODIFIER LETTER ")
            for case in ("SMALL", "CAPITAL"):
                if rest.startswith(case + " ") and f"LATIN {case} LETTER {rest[len(case) + 1:]}" in by_name:
                    add(superscript, by_name[f"LATIN {case} LETTER {rest[len(case) + 1:]}"], char, "superscript")
        if tag == "<wide>" and len(parts) == 1:
            add(full_width, chr(int(parts[0], 16)), char, "full-width")
        if tag == "<font>" and len(parts) == 1:
            base = chr(int(parts[0], 16))
            if name.startswith("MATHEMATICAL "):
                style = next(key for words, key in MATHS.items() if name.startswith(f"MATHEMATICAL {words} "))
                add(maths[style], base, char, style)
            elif char not in NOT_LETTERLIKE and "ITALIC" not in name:
                for start, style in LETTERLIKE.items():
                    if name.startswith(start):
                        add(maths[style], base, char, style)
        if (tag in ("<circle>", "<square>") and "ITALIC" not in name and "BLACK SQUARE" not in name
                and name.startswith(("CIRCLED ", "SQUARED "))):
            enclose("circled" if tag == "<circle>" else "squared", "".join(chr(int(p, 16)) for p in parts), char)
        if tag == "<compat>" and name.startswith("PARENTHESIZED ") and parts[0] == "0028" and parts[-1] == "0029":
            enclose("parenthesized", "".join(chr(int(p, 16)) for p in parts[1:-1]), char)
        for prefix, style in NAMED.items():
            if name.startswith(prefix):
                rest = name.removeprefix(prefix)
                if rest in by_name:
                    enclose(style, by_name[rest], char)
                elif rest.startswith("NUMBER ") and rest.removeprefix("NUMBER ") in NUMBER_WORDS:
                    enclose(style, str(NUMBER_WORDS.index(rest.removeprefix("NUMBER "))), char)
        if category == "Ll" and "SMALL CAPITAL" in name and not name.startswith("MODIFIER"):
            # LATIN LETTER SMALL CAPITAL A, LATIN SMALL CAPITAL LETTER I WITH STROKE → LATIN SMALL LETTER …
            for script in ("LATIN", "GREEK", "CYRILLIC"):
                for prefix in (f"{script} LETTER SMALL CAPITAL ", f"{script} SMALL CAPITAL LETTER "):
                    for kind in ("LETTER", "LIGATURE"):  # (œ is LATIN SMALL LIGATURE OE)
                        if name.startswith(prefix) and f"{script} SMALL {kind} {name[len(prefix):]}" in by_name:
                            add(small_capitals, by_name[f"{script} SMALL {kind} {name[len(prefix):]}"], char, "small capital")
    for letter in SAME_SMALL_CAPITALS:
        add(small_capitals, letter, letter, "small capital")
    for base, form in OTHER_SMALL_CAPITALS.items():
        add(small_capitals, base, form, "small capital")
    for base, form in RAISED.items():
        add(superscript, base, form, "superscript")
    for base, form in LOWERED.items():
        add(subscript, base, form, "subscript")
    for style, pairs in OPERATORS.items():
        for pair in pairs.split():
            add(enclosed[style], pair[0], pair[1], style)
    for style, letters in LETTERS.items():
        for base, char in letters.items():
            add(enclosed[style], base, char, style)
    forms = {"superscript": superscript, "subscript": subscript, "smallCapitals": small_capitals, "fullWidth": full_width, **maths, **enclosed}
    for mapping in forms.values():
        for ascii, char in EQUIVALENTS.items():
            if char in mapping and ascii not in mapping:
                mapping[ascii] = mapping[char]
    entries = lambda maps: ",\n".join(f"  {key}: {json.dumps(dict(sorted(m.items())), ensure_ascii=False, separators=(',', ':'))}" for key, m in maps.items())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(f"// Written by scripts/format-data.py from Unicode {VERSION}: for each style, each character and its form.\n"
                   f"export const FORMS = {{\n{entries(forms)},\n}};\n\n"
                   "// for each enclosed style, the numbers (of more than one digit) with a form of their own\n"
                   f"export const NUMBERS = {{\n{entries(numbers)},\n}};\n\n"
                   "// each character with a mirror image of its own\n"
                   f"export const MIRRORS = {json.dumps(dict(sorted(mirrors(Path(sys.argv[1]) / 'BidiMirroring.txt').items())), ensure_ascii=False, separators=(',', ':'))};\n")
    print(f"Wrote {OUT} ({', '.join(f'{k} {len(m)}' for k, m in forms.items())})", file=sys.stderr)


main()
