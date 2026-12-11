/** Archive ZIP de plusieurs fichiers exportés (fflate, sans compression pour les images déjà compressées). */
import { strToU8, zipSync, type Zippable } from "fflate";

export interface ZipEntry {
  name: string;
  data: Uint8Array | string;
}

/** Noms uniques dans l'archive : « nom.png », « nom-2.png »… */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = n.toLowerCase();
    const count = (seen.get(k) ?? 0) + 1;
    seen.set(k, count);
    if (count === 1) return n;
    const dot = n.lastIndexOf(".");
    return dot > 0 ? `${n.slice(0, dot)}-${count}${n.slice(dot)}` : `${n}-${count}`;
  });
}

export function zipFiles(entries: ZipEntry[]): Uint8Array {
  const names = uniqueNames(entries.map((e) => e.name));
  const z: Zippable = {};
  entries.forEach((e, i) => {
    const data = typeof e.data === "string" ? strToU8(e.data) : e.data;
    const compressible = /\.(svg|json|txt|csv)$/i.test(names[i]!);
    z[names[i]!] = [data, { level: compressible ? 6 : 0 }];
  });
  return zipSync(z);
}
