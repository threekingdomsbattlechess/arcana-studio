/**
 * Jeu d'icônes personnel : codes de symboles « {W} », « {2} », « {T} », « {W/U} »…
 * Les icônes elles-mêmes sont fournies par l'utilisateur (import) : rien n'est intégré au code.
 */

export const COLOR_CODES = ["W", "U", "B", "R", "G"] as const;

const HYBRIDS = COLOR_CODES.flatMap((a, i) => COLOR_CODES.slice(i + 1).map((b) => `${a}/${b}`));

/** Codes proposés dans la grille (l'utilisateur peut en importer d'autres). */
export const KNOWN_CODES: string[] = [
  ...COLOR_CODES,
  "C", "S", "X", "Y", "Z", "T", "Q", "E", "P",
  ...Array.from({ length: 21 }, (_, i) => String(i)),
  ...HYBRIDS,
  ...COLOR_CODES.map((c) => `2/${c}`),
  ...COLOR_CODES.map((c) => `${c}/P`),
  "C/P",
];

const WORDS: Record<string, string> = {
  tap: "T",
  untap: "Q",
  white: "W",
  blanc: "W",
  blue: "U",
  bleu: "U",
  black: "B",
  noir: "B",
  red: "R",
  rouge: "R",
  green: "G",
  vert: "G",
  colorless: "C",
  incolore: "C",
  snow: "S",
  neige: "S",
  energy: "E",
  energie: "E",
  phyrexian: "P",
};

const PART = /^(?:[WUBRGCSXYZTQEP]|\d{1,2})$/;

/** Code canonique (« w » → « W », « tap » → « T », « wu » → « W/U »), ou null si non reconnu. */
export function normalizeSymbolCode(raw: string): string | null {
  let s = raw.trim().replace(/^\{|\}$/g, "").trim();
  if (!s || s.length > 16) return null;
  const word = WORDS[s.toLowerCase()];
  if (word) return word;
  s = s.toUpperCase();
  const parts = s.split(/[\/\-_ ]+/).filter(Boolean).map((p) => WORDS[p.toLowerCase()] ?? p);
  if (parts.length === 1) {
    const p = parts[0]!;
    if (PART.test(p)) return String(/^\d+$/.test(p) ? Number(p) : p);
    // Deux lettres collées : hybride (« WU ») ou phyrexian (« WP ») ; « 2W » = hybride générique
    const m = /^(\d|[WUBRGC])([WUBRGP])$/.exec(p);
    if (m && m[1] !== m[2]) return `${m[1]}/${m[2]}`;
    return null;
  }
  if (parts.length === 2 && parts.every((p) => PART.test(p))) return `${parts[0]}/${parts[1]}`;
  return null;
}

const PREFIX = /^(?:mana|symbole?|symbol|icone?|icon|ms|ico|sym)[\s_\-]*/i;

/** Devine le code d'un fichier : « W.svg », « mana_w.png », « {2}.png », « tap.svg », « wu.png »… */
export function codeFromFileName(fileName: string): string | null {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const stem = base.replace(/\.[a-z0-9]+$/i, "").trim();
  if (!stem) return null;
  return normalizeSymbolCode(stem) ?? normalizeSymbolCode(stem.replace(PREFIX, "")) ?? null;
}

export type TextSegment = { kind: "text"; text: string } | { kind: "sym"; code: string };

const SYM = /\{([^{}\n]{1,16})\}/g;

/** Coupe un texte en morceaux de texte et symboles connus (`has`). Un code inconnu reste du texte. */
export function splitSymbolText(text: string, has: (code: string) => boolean): TextSegment[] {
  const out: TextSegment[] = [];
  let last = 0;
  const push = (t: string) => {
    if (!t) return;
    const prev = out[out.length - 1];
    if (prev?.kind === "text") prev.text += t;
    else out.push({ kind: "text", text: t });
  };
  for (const m of text.matchAll(SYM)) {
    const code = normalizeSymbolCode(m[1]!);
    if (!code || !has(code)) continue;
    push(text.slice(last, m.index));
    out.push({ kind: "sym", code });
    last = m.index! + m[0].length;
  }
  push(text.slice(last));
  return out;
}

/** Codes de symboles cités dans un texte (« {W} », « {2} »…), normalisés. */
export function symbolCodesIn(text: string): string[] {
  const set = new Set<string>();
  for (const m of text.matchAll(SYM)) {
    const c = normalizeSymbolCode(m[1]!);
    if (c) set.add(c);
  }
  return [...set];
}
