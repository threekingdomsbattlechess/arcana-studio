/**
 * Lecture des cartes de la création rapide (espace « Créer ») depuis le tableau de bord.
 * Elles sont gardées dans ce navigateur (IndexedDB « arcana-forge », magasin « cards »), même origine.
 */
export interface QuickCard {
  id: string;
  name: string;
  type: string;
  thumb: string | null;
  updated: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("arcana-forge", 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const n of ["cards", "frames"]) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: "id" });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const okThumb = (s: unknown): s is string => typeof s === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(s);

export async function listQuickCards(limit = 12): Promise<QuickCard[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDb();
  try {
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      const q = db.transaction("cards", "readonly").objectStore("cards").getAll();
      q.onsuccess = () => resolve(q.result as unknown[]);
      q.onerror = () => reject(q.error);
    });
    return rows
      .filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && typeof (r as { id?: unknown }).id === "string")
      .map((r) => ({
        id: r.id as string,
        name: typeof r.name === "string" && r.name ? r.name.slice(0, 80) : "Sans nom",
        type: typeof r.type === "string" ? r.type.slice(0, 80) : "",
        thumb: okThumb(r.thumb) ? r.thumb : null,
        updated: Number(r.updated) || 0,
      }))
      .sort((a, b) => b.updated - a.updated)
      .slice(0, limit);
  } finally {
    db.close();
  }
}
