"use client";
import { createStore, del, entries, get, set, type UseStore } from "idb-keyval";
import { newId } from "../document/ids";
import { FORMAT_VERSION } from "../document/types";
import { MAX_ITEM_VERSIONS, type LibraryItem, type LibraryPayload } from "./types";

let store: UseStore | null = null;
const db = () => (store ??= createStore("arcana-library", "items"));

export async function listItems(): Promise<LibraryItem[]> {
  const all = await entries<string, LibraryItem>(db());
  return all.map(([, v]) => v).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getItem(id: string): Promise<LibraryItem | null> {
  return (await get<LibraryItem>(id, db())) ?? null;
}

export async function createItem(init: { name: string; payload: LibraryPayload; tags?: string[]; folder?: string; thumbnail?: string }): Promise<LibraryItem> {
  const now = new Date().toISOString();
  const item: LibraryItem = {
    id: newId("lib"),
    name: init.name.trim().slice(0, 200) || "Sans nom",
    folder: init.folder ?? "",
    tags: init.tags ?? [],
    favorite: false,
    createdAt: now,
    updatedAt: now,
    thumbnail: init.thumbnail,
    formatVersion: FORMAT_VERSION,
    payload: init.payload,
    history: [],
  };
  await set(item.id, item, db());
  return item;
}

/** Met à jour les métadonnées (nom, dossier, étiquettes, favori) sans créer de version. */
export async function updateMeta(id: string, patch: Partial<Pick<LibraryItem, "name" | "folder" | "tags" | "favorite">>): Promise<LibraryItem | null> {
  const item = await getItem(id);
  if (!item) return null;
  const next = { ...item, ...patch, updatedAt: new Date().toISOString() };
  await set(id, next, db());
  return next;
}

/** Remplace le contenu ; l'ancien contenu est conservé comme version restaurable. */
export async function updatePayload(id: string, payload: LibraryPayload, thumbnail?: string): Promise<LibraryItem | null> {
  const item = await getItem(id);
  if (!item) return null;
  const history = [{ savedAt: item.updatedAt, payload: item.payload, thumbnail: item.thumbnail }, ...item.history].slice(0, MAX_ITEM_VERSIONS);
  const next: LibraryItem = { ...item, payload, thumbnail: thumbnail ?? item.thumbnail, history, updatedAt: new Date().toISOString(), formatVersion: FORMAT_VERSION };
  await set(id, next, db());
  return next;
}

export async function restoreItemVersion(id: string, index: number): Promise<LibraryItem | null> {
  const item = await getItem(id);
  const v = item?.history[index];
  if (!item || !v) return null;
  return updatePayload(id, v.payload, v.thumbnail);
}

export async function duplicateItem(id: string): Promise<LibraryItem | null> {
  const item = await getItem(id);
  if (!item) return null;
  return createItem({ name: `${item.name} (copie)`, payload: structuredClone(item.payload), tags: [...item.tags], folder: item.folder, thumbnail: item.thumbnail });
}

export async function deleteItem(id: string): Promise<void> {
  await del(id, db());
}
