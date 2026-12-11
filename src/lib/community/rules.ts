/**
 * Règles métier de la communauté, sans dépendance serveur : seuil de votes,
 * numérotation des noms publics, pseudonymes, distinctions, similarité des cadres.
 * Le serveur les applique ; le navigateur ne s'en sert que pour l'affichage.
 */
import type { Layer, Paint } from "../document/types";
import type { FramePayload } from "../library/types";

/** Seuil strict : 20 votes positifs valides (de 20 comptes différents). */
export const VOTE_THRESHOLD = 20;
/** Paliers notifiés au créateur. */
export const VOTE_MILESTONES = [5, 10, 15, 19, 20] as const;
/** Distinctions (nombre de cadres validés). */
export const BADGE_THRESHOLDS = [1, 5, 10, 25, 50, 100] as const;
/** Au-delà de cette similarité avec un cadre existant, la proposition est refusée. */
export const MAX_SIMILARITY = 0.9;

/**
 * Nom public d'un cadre validé. `priorValidated` = nombre de cadres du créateur
 * déjà validés avant celui-ci. 0 → « Pseudo », 1 → « Pseudo+01 », 10 → « Pseudo+10 », 100 → « Pseudo+100 ».
 */
export function publicFrameName(username: string, priorValidated: number): string {
  if (!Number.isInteger(priorValidated) || priorValidated < 0) throw new Error("Numéro de validation invalide");
  if (priorValidated === 0) return username;
  return `${username}+${String(priorValidated).padStart(2, "0")}`;
}

/** Pseudonyme : 3 à 24 lettres, chiffres, « _ » ou « - ». Le « + » est réservé aux noms de cadres. */
export const USERNAME_RE = /^[\p{L}\p{N}_-]{3,24}$/u;

export function usernameError(name: string): string | null {
  if (!USERNAME_RE.test(name)) return "Le pseudonyme doit faire 3 à 24 caractères : lettres, chiffres, « _ » ou « - » (pas d'espace ni de « + »).";
  return null;
}

export function usernameKey(name: string): string {
  return name.normalize("NFC").toLowerCase();
}

export function passwordError(pw: string): string | null {
  if (pw.length < 10) return "Le mot de passe doit contenir au moins 10 caractères.";
  if (pw.length > 200) return "Mot de passe trop long (200 caractères maximum).";
  return null;
}

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

export interface VoteProgress {
  positive: number;
  percent: number;
  remaining: number;
  reached: boolean;
  message: string;
}

export function voteProgress(positive: number): VoteProgress {
  const p = Math.max(0, Math.floor(positive));
  const reached = p >= VOTE_THRESHOLD;
  const remaining = Math.max(0, VOTE_THRESHOLD - p);
  return {
    positive: p,
    percent: Math.min(100, Math.round((p / VOTE_THRESHOLD) * 100)),
    remaining,
    reached,
    message: reached
      ? "Seuil de 20 votes positifs atteint."
      : `Encore ${remaining} vote${remaining > 1 ? "s" : ""} positif${remaining > 1 ? "s" : ""} pour atteindre la validation.`,
  };
}

export function milestonesReached(positive: number): number[] {
  return VOTE_MILESTONES.filter((m) => positive >= m);
}

export function earnedBadges(validatedCount: number): { threshold: number; label: string }[] {
  return BADGE_THRESHOLDS.filter((t) => validatedCount >= t).map((t) => ({
    threshold: t,
    label: t === 1 ? "Premier cadre validé" : `${t} cadres validés`,
  }));
}

/* ---------- Empreinte, similarité, contenu canonique ---------- */

/** Hachage FNV-1a 32 bits (empreinte rapide, pas cryptographique). */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function paintKey(p: Paint | undefined): string {
  if (!p || p.kind === "none") return "none";
  const q = (c: string) => quantize(c);
  if (p.kind === "solid") return `s${q(p.color)}`;
  return `${p.kind[0]}${p.stops.map((s) => q(s.color)).join("-")}`;
}

/** Couleur ramenée à 4 bits par canal (les retouches infimes ne changent pas l'empreinte). */
function quantize(color: string): string {
  const m = /^#([0-9a-f]{6})/i.exec(color);
  if (!m) return "?";
  const n = parseInt(m[1]!, 16);
  return [(n >> 20) & 15, (n >> 12) & 15, (n >> 4) & 15].map((v) => v.toString(16)).join("");
}

function leaves(layers: Layer[], ox = 0, oy = 0, sx = 1, sy = 1, out: { l: Layer; x: number; y: number; w: number; h: number }[] = []) {
  for (const l of layers) {
    if (!l.visible) continue;
    if (l.type === "group") {
      leaves(l.children, ox + l.x * sx, oy + l.y * sy, sx * l.scaleX, sy * l.scaleY, out);
    } else {
      out.push({ l, x: ox + l.x * sx, y: oy + l.y * sy, w: l.width * sx, h: l.height * sy });
    }
  }
  return out;
}

/**
 * Empreinte structurelle : un jeton par élément visible (type, rôle, position et taille
 * relatives quantifiées, couleurs, texte, image). Sert au contrôle de similarité.
 */
export function frameFingerprint(p: Pick<FramePayload, "layers" | "assetData" | "widthMm" | "heightMm">): string[] {
  const W = (p.widthMm / 25.4) * 300;
  const H = (p.heightMm / 25.4) * 300;
  const g = (v: number, d: number) => Math.round((v / d) * 40);
  const tokens: string[] = [];
  for (const { l, x, y, w, h } of leaves(p.layers)) {
    const parts = [l.type, l.role, g(x, W), g(y, H), g(w, W), g(h, H), l.blendMode === "destination-out" ? "cut" : ""];
    if ("fill" in l) parts.push(paintKey(l.fill));
    if ("stroke" in l && l.stroke.enabled) parts.push(`k${quantize(l.stroke.color)}`);
    if (l.type === "text") parts.push(fnv1a(l.text.trim().toLowerCase()));
    if (l.type === "image") parts.push(fnv1a(p.assetData[l.assetId] ?? l.assetId));
    tokens.push(parts.join("|"));
  }
  return tokens.sort();
}

/** Similarité de Jaccard sur multiensembles (0 = rien en commun, 1 = identiques). */
export function fingerprintSimilarity(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 1;
  const count = (arr: string[]) => {
    const m = new Map<string, number>();
    for (const t of arr) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  };
  const ma = count(a);
  const mb = count(b);
  let inter = 0;
  let union = 0;
  for (const k of new Set([...ma.keys(), ...mb.keys()])) {
    const x = ma.get(k) ?? 0;
    const y = mb.get(k) ?? 0;
    inter += Math.min(x, y);
    union += Math.max(x, y);
  }
  return union ? inter / union : 1;
}

/** Contenu canonique (sans identifiants, nombres arrondis) : deux copies identiques donnent la même chaîne. */
export function canonicalFrame(p: Pick<FramePayload, "layers" | "assetData" | "widthMm" | "heightMm" | "cornerRadiusMm">): string {
  const clean = (v: unknown, key?: string): unknown => {
    if (typeof v === "number") return Math.round(v * 100) / 100;
    if (Array.isArray(v)) return v.map((x) => clean(x));
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) {
        if (k === "id" || k === "name" || k === "locked" || k === "versions") continue;
        const val = (v as Record<string, unknown>)[k];
        out[k] = k === "assetId" && typeof val === "string" ? fnv1a(p.assetData[val] ?? val) : clean(val, k);
      }
      return out;
    }
    void key;
    return v;
  };
  return JSON.stringify({ w: clean(p.widthMm), h: clean(p.heightMm), r: clean(p.cornerRadiusMm), layers: clean(p.layers) });
}

/* ---------- Couleurs dominantes ---------- */

export const COLOR_FAMILIES = ["rouge", "orange", "jaune", "vert", "bleu", "violet", "rose", "blanc", "noir", "gris", "brun"] as const;
export type ColorFamily = (typeof COLOR_FAMILIES)[number];

export function colorFamily(hex: string): ColorFamily | null {
  const m = /^#([0-9a-f]{6})/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (l > 0.9 && s < 0.5) return "blanc";
  if (l < 0.13) return "noir";
  if (s < 0.15) return l > 0.75 ? "blanc" : "gris";
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  if (h < 15 || h >= 345) return l > 0.7 ? "rose" : "rouge";
  if (h < 40) return l < 0.4 ? "brun" : "orange";
  if (h < 65) return l < 0.35 ? "brun" : "jaune";
  if (h < 170) return "vert";
  if (h < 255) return "bleu";
  if (h < 290) return "violet";
  return "rose";
}

/** Couleurs dominantes (pondérées par la surface des éléments) et familles de couleurs. */
export function dominantColors(p: Pick<FramePayload, "layers">, max = 4): { colors: string[]; families: ColorFamily[] } {
  const weight = new Map<string, number>();
  const add = (c: string, w: number) => {
    const m = /^#([0-9a-f]{6})/i.exec(c);
    if (!m || w <= 0) return;
    const k = `#${m[1]!.toUpperCase()}`;
    weight.set(k, (weight.get(k) ?? 0) + w);
  };
  for (const { l, w, h } of leaves(p.layers)) {
    if (l.blendMode === "destination-out" || l.blendMode === "destination-in") continue;
    const area = Math.abs(w * h) * l.opacity;
    if ("fill" in l) {
      const f = l.fill;
      if (f.kind === "solid") add(f.color, area);
      else if (f.kind !== "none") for (const s of f.stops) add(s.color, area / f.stops.length);
    }
    if ("stroke" in l && l.stroke.enabled) add(l.stroke.color, (Math.abs(w) + Math.abs(h)) * 2 * l.stroke.width * l.opacity);
  }
  const sorted = [...weight.entries()].sort((a, b) => b[1] - a[1]);
  const colors = sorted.slice(0, max).map(([c]) => c);
  const famWeight = new Map<ColorFamily, number>();
  for (const [c, w] of sorted) {
    const f = colorFamily(c);
    if (f) famWeight.set(f, (famWeight.get(f) ?? 0) + w);
  }
  const total = [...famWeight.values()].reduce((a, b) => a + b, 0) || 1;
  const families = [...famWeight.entries()].filter(([, w]) => w / total >= 0.08).sort((a, b) => b[1] - a[1]).map(([f]) => f);
  return { colors, families };
}
