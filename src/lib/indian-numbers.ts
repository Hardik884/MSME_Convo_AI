// Field notes give amounts the way people speak: "2 lakh", "dedh hazar", "20k", "1.5 cr", "साढ़े 3 लाख",
// "दीड लाख". This adds the exact number after each one, e.g. "2.5 lakh (= 250000)", so the AI never
// has to convert it itself. Numbers written as words ("teen lakh") are left to the AI.

const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const toAsciiDigits = (s: string) => s.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));

const UNITS: [RegExp, number][] = [
  [/^(crores?|cr|करोड़|करोड|कोटी)$/i, 1e7],
  [/^(lakhs?|lacs?|लाख)$/i, 1e5],
  [/^(thousand|hazaa?r|hajaa?r|हज़ार|हजार)$/i, 1e3],
  [/^(hundred|sau|सौ|शे)$/i, 100],
  [/^k$/i, 1e3],
];

// Words that stand for a number or change the next one (Hindi and Marathi, romanised or not).
const ALONE: [RegExp, number][] = [
  [/^(dedh|derh|डेढ़|डेढ|दीड|deed)$/i, 1.5],
  [/^(dhai|dhaai|adhai|ढाई|अढ़ाई|अडीच|adich)$/i, 2.5],
];
const BEFORE: [RegExp, (n: number) => number][] = [
  [/^(saa?dhe|साढ़े|साढे|साडे)$/i, (n) => n + 0.5],
  [/^(sava|savva|सवा)$/i, (n) => n + 0.25],
  [/^(paune|पौने|पावणे)$/i, (n) => n - 0.25],
];

const NUM = String.raw`[0-9०-९]+(?:\.[0-9०-९]+)?`;
const WORD = String.raw`[a-z\u0900-\u097F]+`;
const UNIT_WORD = String.raw`crores?|cr|करोड़|करोड|कोटी|lakhs?|lacs?|लाख|thousand|hazaa?r|hajaa?r|हज़ार|हजार|hundred|sau|सौ|शे`;

// e.g. "saadhe 3 lakh", "2.5 lakh", "dedh lakh", "20k"
const PATTERN = new RegExp(
  String.raw`(?<![\p{L}\p{N}.])(?:(${WORD})\s+)?(${NUM}|dedh|derh|deed|डेढ़|डेढ|दीड|dhai|dhaai|adhai|adich|ढाई|अढ़ाई|अडीच)\s*(${UNIT_WORD}|k)(?![\p{L}\p{N}])(?!\s*\(=)`,
  "giu",
);

const format = (n: number) => String(Math.round(n * 100) / 100);

/** Adds the exact number after spoken amounts: "dedh lakh" → "dedh lakh (= 150000)". */
export function annotateAmounts(text: string): string {
  return text.replace(PATTERN, (match, before: string | undefined, num: string, unit: string) => {
    const multiplier = UNITS.find(([re]) => re.test(unit))?.[1];
    if (!multiplier) return match;
    // "k" only counts straight after digits ("20k"), not as a separate word.
    if (unit.toLowerCase() === "k" && /\s/.test(match.slice(match.lastIndexOf(num) + num.length))) return match;

    let n = ALONE.find(([re]) => re.test(num))?.[1] ?? Number(toAsciiDigits(num));
    let prefix = "";
    if (before) {
      const change = BEFORE.find(([re]) => re.test(before))?.[1];
      if (change) n = change(n);
      else prefix = `${before} `; // an ordinary word, not part of the amount
    }
    if (!Number.isFinite(n)) return match;
    return `${prefix}${match.slice(prefix.length)} (= ${format(n * multiplier)})`;
  });
}
