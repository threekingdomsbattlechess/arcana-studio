"use client";
import { MAX_IMAGE_BYTES, guessType } from "@/lib/assets/import";

/** Fichiers images d'une archive ZIP (dossiers ignorés, fichiers cachés et __MACOSX exclus). */
export async function filesFromZip(zip: File, max = 80, what = "calques"): Promise<File[]> {
  const { unzipSync } = await import("fflate");
  const entries = unzipSync(new Uint8Array(await zip.arrayBuffer()), {
    filter: (f) => !f.name.endsWith("/") && !/(^|\/)(__MACOSX|\.)/.test(f.name) && /\.(png|webp|jpe?g|svg)$/i.test(f.name) && f.originalSize <= MAX_IMAGE_BYTES,
  });
  const names = Object.keys(entries).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  if (names.length === 0) throw new Error("L'archive ne contient aucune image PNG, WebP, JPEG ou SVG.");
  if (names.length > max) throw new Error(`Trop de ${what} dans l'archive (${max} au maximum).`);
  return names.map((n) => {
    const base = n.split("/").pop()!;
    const type = guessType(base);
    return new File([entries[n]!.slice().buffer as ArrayBuffer], base, { type });
  });
}

