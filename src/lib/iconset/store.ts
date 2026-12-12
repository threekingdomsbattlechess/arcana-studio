"use client";
/**
 * Jeu d'icônes personnel, conservé dans le navigateur (IndexedDB) : jamais envoyé au serveur
 * ni publié. Une icône garde le même identifiant d'image d'une carte à l'autre.
 */
import { clear, createStore, del, entries, set, type UseStore } from "idb-keyval";
import type { AssetMeta } from "../document/types";

export interface StoredIcon {
  code: string;
  assetId: string;
  dataUrl: string;
  meta: AssetMeta;
}

let store: UseStore | null = null;
const db = () => (store ??= createStore("arcana-iconset", "icons"));

export async function listIcons(): Promise<Record<string, StoredIcon>> {
  const all = await entries<string, StoredIcon>(db());
  return Object.fromEntries(all);
}

export async function putIcon(icon: StoredIcon): Promise<void> {
  await set(icon.code, icon, db());
}

export async function removeIcon(code: string): Promise<void> {
  await del(code, db());
}

export async function clearIcons(): Promise<void> {
  await clear(db());
}
