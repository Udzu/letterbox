import { test } from "node:test";
import assert from "node:assert/strict";
import { convert, describeGaps, joinPiece, splitPiece, rotatedText, transform, TRANSFORMS, ENCLOSED, gaps, enclosedKey, hasNumbers, LETTER_FORMS, MATHS, mathsKey, STYLE } from "../src/format/format.js";
import { FORMS } from "../src/format/format.js";

test("convert keeps characters without a form as they are, in runs", () => {
  assert.deepEqual(convert("x² + 1", "superscript"), [["ˣ", true], ["²", false], [" ⁺ ¹", true]]);
  assert.deepEqual(convert("", "superscript"), []);
  assert.deepEqual(convert("H2O\n", "subscript"), [["H", false], ["₂", true], ["O", false], ["\n", true]]);
  assert.deepEqual(convert("Small caps", "smallCapitals"), [["Sᴍᴀʟʟ ᴄᴀᴘꜱ", true]]);
  assert.deepEqual(convert("Max 2 é!", "smallCapitals"), [["Mᴀx 2 ", true], ["é", false], ["!", true]]);
});

test("the forms are true forms of the letters, across scripts", () => {
  const all = (style, text) => [...text].map((ch) => FORMS[style][ch] ?? "?").join("");
  assert.equal(all("superscript", "abcdefghijklmnopqrstuvwxyz"), "ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖ𐞥ʳˢᵗᵘᵛʷˣʸᶻ");
  assert.equal(all("superscript", "ABCDEFGHIJKLMNOPQRSTUVWXYZ"), "ᴬᴮꟲᴰᴱꟳᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾꟴᴿ꟱ᵀᵁⱽᵂ???");
  assert.equal(all("superscript", "0123456789+-=()!:"), "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ꜝ˸");
  assert.equal(all("superscript", "ªº"), "??");
  assert.equal(all("superscript", ",."), "??");
  assert.equal(all("subscript", "*"), "⁎");
  assert.equal(all("smallCapitals", "ƀ"), "ᴃ");
  assert.equal(all("superscript", "ᴈɜ"), "?ᶟ");
  assert.equal(all("subscript", "aehijklmnoprstuvwxyzə"), "ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥ₝ₓ₞₟ₔ");
  assert.equal(all("subscript", "βγρφχабв"), "ᵦᵧᵨᵩᵪ𞁑𞁒𞁓");
  assert.equal(all("smallCapitals", "abcdefghijklmnopqrstuvwxyz"), "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘꞯʀꜱᴛᴜᴠᴡxʏᴢ");
  assert.equal(all("smallCapitals", "œæγлA"), "ɶᴁᴦᴫ?");
});

test("the mathematical styles", () => {
  for (const key of Object.keys(STYLE)) assert.ok(FORMS[key] || key === "braille" || key === "morse", key);
  for (const { key } of [...LETTER_FORMS, ...MATHS]) assert.ok(STYLE[key] ?? STYLE[mathsKey(key, false, false)], key);
  assert.equal(Object.keys(STYLE).length, 33);
  assert.equal(mathsKey("serif", false, false), "serifBold");
  assert.equal(mathsKey("serif", false, true), "serifItalic");
  assert.equal(mathsKey("sans", true, true), "sansBoldItalic");
  assert.equal(mathsKey("script", true, true), "scriptBold");
  assert.equal(mathsKey("monospace", true, true), "monospace");
  assert.equal(STYLE.sansBoldItalic.noun, "sans-serif bold italic");
  assert.deepEqual(convert("Hi, h2!", "serifItalic"), [["𝐻𝑖, ℎ", true], ["2", false], ["!", true]]);
  assert.deepEqual(convert("BEHLZ ego", "script"), [["ℬℰℋℒ𝒵 ℯℊℴ", true]]);
  assert.deepEqual(convert("CHIRZ", "fraktur"), [["ℭℌℑℜℨ", true]]);
  assert.deepEqual(convert("CHNPQRZ πΓ", "doubleStruck"), [["ℂℍℕℙℚℝℤ ℼℾ", true]]);
  assert.deepEqual(convert("ℓ", "script"), [["ℓ", false]]);
  assert.deepEqual(convert("αβ ∇∂ ϑ", "sansBoldItalic"), [["𝞪𝞫 𝞩𝟃 𝟅", true]]);
  assert.deepEqual(convert("ıȷ", "serifItalic"), [["𝚤𝚥", true]]);
});

// (the runs joined up where they're alike, as numbers' pieces are runs of their own)
const merged = (runs) => runs.reduce((list, [text, ok]) => {
  if (list.length > 0 && list.at(-1)[1] === ok) list.at(-1)[0] += text;
  else list.push([text, ok]);
  return list;
}, []);

test("the enclosed styles", () => {
  assert.deepEqual(merged(convert("Step 12, 2027, 07, 50!", "circled")), [["Ⓢⓣⓔⓟ ⑫, ②⓪②⑦, ⓪⑦, ㊿!", true]]);
  assert.deepEqual(merged(convert("20", "circled", { wholeNumbers: false })), [["②⓪", true]]);
  assert.deepEqual(merged(convert("Ab 11", "circledNegative")), [["🅐", true], ["b", false], [" ⓫", true]]);
  assert.deepEqual(merged(convert("a+b×c", "circled")), [["ⓐ⊕ⓑ⊗ⓒ", true]]);
  assert.deepEqual(merged(convert("ㄱ가 一 ア", "circled")), [["㉠㉮ ㊀ ㋐", true]]);
  assert.deepEqual(merged(convert("aA 20 21", "parenthesized")), [["⒜🄐 ⒇ ⑵⑴", true]]);
  assert.deepEqual(merged(convert("OK 1", "squared")), [["🄾🄺 ", true], ["1", false]]);
  assert.deepEqual(merged(convert("Dd", "squared")), [["🄳🆥", true]]);
  assert.deepEqual(merged(convert("SOS?", "squaredNegative")), [["🆂🅾🆂🯄", true]]);
  assert.equal(enclosedKey("parenthesized", true), "parenthesized");
  assert.equal(STYLE.circledNegative.noun, "negative circled");
  assert.deepEqual(ENCLOSED.filter(({ key }) => hasNumbers(key)).map(({ key }) => key), ["circled", "parenthesized"]);
  assert.ok(hasNumbers("circledNegative") && !hasNumbers("squaredNegative"));
});

test("gaps: the basic letters and digits a style lacks, described", () => {
  assert.equal(gaps("superscript"), "XYZ");
  assert.equal(gaps("smallCapitals"), "");
  assert.equal(gaps("circled"), "");
  assert.equal(describeGaps(gaps("subscript")), "A–Z, b–d, f, g or q");
  assert.equal(describeGaps(gaps("squared")), "a–z (apart from d) or 0–9");
  assert.equal(describeGaps("x"), "x");
  assert.equal(describeGaps("XY"), "X or Y");
});

const flat = (lines) => lines.map((cells) => cells.map(([form]) => form).join("")).join("\n");
test("the transformations", () => {
  assert.equal(flat(transform("Hello, world!\n(1 + 2)", "upsideDown")), "(↊ + ⇂)\n¡pꞁɹoʍ ‘oꞁꞁǝH");
  assert.equal(flat(transform("¡pꞁɹoʍ ‘oꞁꞁǝH", "upsideDown")), "Hello, world!");
  assert.equal(flat(transform("ACEFGV", "upsideDown")), "Ʌ⅁ℲƎƆⱯ");
  // (a left-to-right mark after a right-to-left form, where the next is right-to-left or a digit)
  assert.equal(flat(transform("4 W", "upsideDown")), "𐤵\u200e ߈");
  assert.equal(flat(transform("07", "mirrored")), "ߖ\u200e0");
  assert.equal(flat(transform("r a", "mirrored")), "ɒ ר");
  assert.equal(flat(transform("ra", "mirrored")), "ɒר");
  assert.equal(flat(transform("ar.", "mirrored")), ".רɒ");
  assert.equal(flat(transform("∽", "mirrored")), "~");
  assert.equal(flat(transform("Bad (x ≤ y)?", "mirrored")), "⸮(ჸ ≥ x) bɒꓭ");
  assert.equal(flat(transform("dog", "rotatedLeft")), "ᓀᴑთ");
  assert.equal(flat(transform("ᓀᴑთ", "rotatedRight")), "dog");
  assert.equal(flat(transform("⬭", "rotatedRight")), "O");
  assert.deepEqual(transform("ñ1", "mirrored"), [[["⨡", true], ["ñ", false]]]);
  assert.deepEqual(transform("a b", "rotatedLeft"), [[["σ", true], [" ", true], ["ᓄ", true]]]);
  for (const { key } of TRANSFORMS) assert.equal(gaps(key), "", key);
  assert.deepEqual(transform("a€", "rotatedRight"), [[["o̗", true], ["€", false]]]);
  for (const key of ["upsideDown", "mirrored", "rotatedRight"]) assert.equal(flat(transform("@", key)), "꩜", key);
  assert.deepEqual(transform("@", "rotatedLeft"), [[["@", true]]]);
  assert.equal(flat(transform("꩜", "rotatedLeft")), "@");
  assert.equal(flat(transform("¬⌐", "mirrored")), "¬⌐");
  assert.equal(flat(transform("¬⌙", "upsideDown")), "¬⌙");
  assert.equal(flat(transform("£ヲ", "upsideDown")), "£ヲ");
  assert.deepEqual(transform("Øø", "upsideDown"), [[["ø", true], ["Ø", true]]]);
  assert.deepEqual(transform("¥", "mirrored"), [[["¥", true]]]);
  assert.equal(flat(transform("“”„⹂±∓", "upsideDown")), "±∓”“⹂„");
  assert.equal(flat(transform("“”„⹂±∓", "mirrored")), "∓±„⹂“”");
  assert.equal(flat(transform("Þþ§µᖹ", "upsideDown")), "µᖹ§þÞ");
  // (accented letters: the letter's form and its accents', composed where they can be)
  assert.equal(flat(transform("éàâōüñčůċă", "upsideDown")), "ɐ̯ɔ̣n̥ɔ̭ṵn̤o̱ɐ̬ɐ̖ǝ̗");
  assert.equal(flat(transform("ɐ̯ɔ̣n̥ɔ̭ṵn̤o̱ɐ̬ɐ̖ǝ̗", "upsideDown")), "éàâōüñčůċă");
  assert.equal(flat(transform("òéüâ", "mirrored")), "ɒ̂üɘ̀ó");
  assert.equal(flat(transform("ɒ̂üɘ̀ó", "mirrored")), "òéüâ");
  assert.deepEqual(transform("ñ", "mirrored"), [[["ñ", false]]]);
  assert.equal(flat(transform("ç", "upsideDown")), "\u0254\u1de4");
  assert.equal(flat(transform("\u0254\u1de4", "upsideDown")), "ç");
  // (an accented i or j loses its dot, and turns back)
  assert.equal(flat(transform("ïíĵ", "upsideDown")), "\u017f\u032c\u0131\u0317\u0131\u0324");
  assert.equal(flat(transform("\u017f\u032c\u0131\u0317\u0131\u0324", "upsideDown")), "ïíĵ");
  assert.equal(flat(transform("ĵ", "mirrored")), "\u0269\u0302");
  assert.equal(flat(transform("\u0269\u0302", "mirrored")), "ĵ");
  assert.equal(flat(transform("ij", "upsideDown")), "ſ̣ᴉ");
  assert.equal(flat(transform("ıșț", "upsideDown")), "\u0287\u0312s\u0312\u0131");
  assert.equal(flat(transform("\u0287\u0312s\u0312\u0131", "upsideDown")), "ıșț");
  assert.deepEqual(transform("ü", "rotatedRight"), [[["ü", false]]]);
  assert.deepEqual(transform("ǘ", "upsideDownSupported"), [[["n̤̗", true]]]);
  assert.equal(flat(transform("!,.|?", "rotatedLeft")), "– ·︑ .—ᕆ.");
  assert.equal(flat(transform("!.|?", "rotatedRight")), "· –. —·ᕃ");
  assert.equal(STYLE.rotatedLeft.unit, "character");
  assert.equal(flat(transform("Mass", "rotatedLeft")), "ᓬσᔥᔥ");
  assert.equal(flat(transform("M2", "upsideDownSupported")), "حW");
  assert.equal(flat(transform("حƐ", "upsideDownSupported")), "32");
  assert.equal(flat(transform("IVY", "rotatedLeftSupported")), "—ᐳ⤚");
  assert.equal(flat(transform("—ᐳ⤚", "rotatedRightSupported")), "IVY");
  assert.equal(STYLE.mirroredSupported.noun, "mirrored");
});

test("rotated text copies one character to a line", () => {
  assert.equal(rotatedText(transform("ab c\nd", "rotatedRight"), "rotatedRight"), "o̗\nᓂ\n\nᴒ\n\nᓇ");
  assert.equal(rotatedText(transform("ab\nd", "rotatedLeft"), "rotatedLeft"), "ᓀ\n\nᓄ\nσ");
});

test("full-width and plain", () => {
  assert.deepEqual(convert("Hi, 2 ¥!", "fullWidth"), [["Ｈｉ，　２　￥！", true]]);
  assert.deepEqual(convert("é", "fullWidth"), [["é", false]]);
  const plain = (text) => convert(text, "plain").map(([t]) => t).join("");
  assert.equal(plain("ᴛʜᴇ 𝐛𝐨𝐥𝐝 Ⓢⓣⓔⓟ ⑫ ㊿ x²⁻¹ ＡＢ　ｃ 🆥 ꜝ ㉠㉮"), "the bold Step 12 50 x2-1 AB c d ! ㄱ가");
  assert.equal(plain("⊖⊛ ¹²"), "-* 12");
  assert.equal(plain("ɐ ʇ ʞ"), "ɐ ʇ ʞ");
  assert.ok(convert("anything ✓", "plain").every(([, ok]) => ok));
});

// (checked against liblouis's en-ueb-g1 table)
test("uncontracted Braille", () => {
  const b = (text) => convert(text, "braille").map(([t, ok]) => (ok ? t : `[${t}]`)).join("").replaceAll("⠀", " ");
  assert.deepEqual(convert("a b\n c", "braille"), [["⠁⠀⠃\n⠀⠉", true]]);
  assert.equal(b("The cat sat on the mat."), "⠠⠞⠓⠑ ⠉⠁⠞ ⠎⠁⠞ ⠕⠝ ⠞⠓⠑ ⠍⠁⠞⠲");
  assert.equal(b("Room 101 has 3a, 3k"), "⠠⠗⠕⠕⠍ ⠼⠁⠚⠁ ⠓⠁⠎ ⠼⠉⠰⠁⠂ ⠼⠉⠅");
  assert.equal(b("1,234.5 12-15"), "⠼⠁⠂⠃⠉⠙⠲⠑ ⠼⠁⠃⠤⠼⠁⠑");
  assert.equal(b("HELLO World HELLOs MacDONALD X-RAY CD's"), "⠠⠠⠓⠑⠇⠇⠕ ⠠⠺⠕⠗⠇⠙ ⠠⠠⠓⠑⠇⠇⠕⠠⠄⠎ ⠠⠍⠁⠉⠠⠠⠙⠕⠝⠁⠇⠙ ⠠⠭⠤⠠⠠⠗⠁⠽ ⠠⠠⠉⠙⠄⠎");
  assert.equal(b("ONE TWO 3 FOUR, five"), "⠠⠠⠠⠕⠝⠑ ⠞⠺⠕ ⠼⠉ ⠋⠕⠥⠗⠂⠠⠄ ⠋⠊⠧⠑");
  assert.equal(b("a,b a, b a?b ok? (?)"), "⠁⠰⠂⠃ ⠁⠂ ⠃ ⠁⠰⠦⠃ ⠕⠅⠦ ⠐⠣⠰⠦⠐⠜");
  assert.equal(b('he said "hi," a"b'), "⠓⠑ ⠎⠁⠊⠙ ⠦⠓⠊⠂⠴ ⠁⠠⠶⠃");
  assert.equal(b("naïve ÉCOLE Æsop x² ½"), "⠝⠁⠘⠒⠊⠧⠑ ⠠⠠⠘⠌⠑⠉⠕⠇⠑ ⠠⠁⠠⠘⠖⠑⠎⠕⠏ ⠭⠰⠔⠼⠃ ⠼⠁⠌⠃");
  assert.equal(b("ж\nok"), "[ж]\n⠕⠅");
});

test("Morse code", () => {
  const m = (text) => convert(text, "morse").map(([t, ok]) => (ok ? t : `[${t}]`)).join("");
  assert.equal(m("SOS"), "··· −−− ···");
  assert.equal(m("Hi, 2 u!"), "···· ·· −−··−− / ··−−− / ··− −·−·−−");
  assert.equal(m("a  b\nc"), "·− / −···\n−·−·");
  assert.equal(m("Ðð Đđ"), "··−−· ··−−· / ··−·· ··−··");
  assert.equal(m("ß#"), "[ß] [#]");
});

test("numbers split and joined by clicking", () => {
  const text = (runs) => runs.map(([t]) => t).join("");
  assert.equal(text(convert("212 12", "circled")), "②①② ⑫");
  assert.equal(text(convert("212", "circled", { pieces: new Map([["0:212", [2, 1]]]) })), "㉑②");
  assert.equal(text(convert("212", "circled", { pieces: new Map([["0:212", [1, 2]]]) })), "②⑫");
  const [, , details] = convert("212", "circled")[1];
  assert.deepEqual(details, { id: "0:212", digits: "212", pieces: [1, 1, 1], at: 1, left: true, right: true });
  assert.deepEqual(convert("07", "circled").map(([, , d]) => [d.left, d.right]), [[false, false], [false, false]]);
  assert.deepEqual(splitPiece([2, 1], 0), [1, 1, 1]);
  assert.deepEqual(joinPiece([2, 1], 1, "left"), [1, 2]);
  assert.deepEqual(joinPiece([1, 2, 1], 2, "left"), [1, 1, 2]);
  assert.deepEqual(joinPiece([1, 1, 1], 0, "right"), [2, 1]);
});

// (checked against liblouis's en-ueb-g2 table, which agrees on 99% of the 25,000 commonest words)
test("contracted Braille", () => {
  const b = (text, options = {}) => convert(text, "braille", { braille: { contracted: true, ...options } }).map(([t]) => t).join("").replaceAll("⠀", " ");
  assert.equal(b("The cat sat on the mat."), "⠠⠮ ⠉⠁⠞ ⠎⠁⠞ ⠕⠝ ⠮ ⠍⠁⠞⠲");
  assert.equal(b("but b ab about quickly friends"), "⠃ ⠰⠃ ⠰⠁⠃ ⠁⠃ ⠟⠅⠇⠽ ⠋⠗⠎");
  assert.equal(b("in was. (in) st it's can't"), "⠔ ⠺⠁⠎⠲ ⠐⠣⠔⠐⠜ ⠎⠞ ⠭⠄⠎ ⠉⠄⠞");
  assert.equal(b("year business effort being been dish discover"), "⠽⠑⠜ ⠃⠥⠎⠊⠰⠎ ⠑⠋⠿⠞ ⠆⠬ ⠃⠑⠢ ⠙⠊⠩ ⠲⠉⠕⠧⠻");
  assert.equal(b("money someone suggestion shadow THE Th"), "⠍⠐⠕⠽ ⠐⠎⠐⠕ ⠎⠥⠶⠑⠎⠰⠝ ⠩⠁⠙⠪ ⠠⠠⠮ ⠠⠞⠓");
  // (clicking: refusing ea in react, and choosing th over st in isthmus)
  assert.equal(b("react"), "⠗⠂⠉⠞");
  assert.equal(b("react", { refused: new Set(["1:2:⠂"]) }), "⠗⠑⠁⠉⠞");
  assert.equal(b("isthmus"), "⠊⠌⠓⠍⠥⠎");
  assert.equal(b("isthmus", { forced: new Set(["2:2:⠹"]) }), "⠊⠎⠹⠍⠥⠎");
  const runs = convert("isthmus", "braille", { braille: { contracted: true } });
  assert.deepEqual(runs.map(([t, , d]) => [t, d?.braille === undefined ? "" : d.braille ?? d.options.map((o) => o.id).join()]),
    [["⠊", ""], ["⠌", "1:2:⠌"], ["⠓", "2:2:⠹"], ["⠍⠥⠎", ""]]);
});
