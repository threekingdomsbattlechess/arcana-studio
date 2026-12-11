"use client";
import { useEffect, useState } from "react";
import type { Card } from "@/lib/document/types";
import { faceThumbnail } from "../canvas/offscreen";
import { useEditor } from "@/store/editor";

/** Miniatures mises en cache par objet carte (immuable) : une carte non modifiée n'est jamais recalculée. */
const cache = new WeakMap<Card, Map<number, string>>();
let queue: Promise<unknown> = Promise.resolve();

function thumb(card: Card, assets: Record<string, string>, width: number): Promise<string> {
  const hit = cache.get(card)?.get(width);
  if (hit) return Promise.resolve(hit);
  // Rendus hors écran sérialisés : évite de saturer le navigateur avec une grande collection
  const p = queue.then(() => faceThumbnail(card, card.faces[0]!, assets, width));
  queue = p.catch(() => undefined);
  return p.then((url) => {
    if (!cache.has(card)) cache.set(card, new Map());
    cache.get(card)!.set(width, url);
    return url;
  });
}

export function CardThumb({ card, width = 96, className }: { card: Card; width?: number; className?: string }) {
  const assets = useEditor((s) => s.assets);
  const [src, setSrc] = useState<string | null>(() => cache.get(card)?.get(width) ?? null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      thumb(card, assets, width).then((u) => alive && setSrc(u)).catch(() => undefined);
    }, cache.get(card)?.get(width) ? 0 : 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [card, assets, width]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={className} style={{ width, aspectRatio: `${card.widthMm} / ${card.heightMm}` }} />
  ) : (
    <div className={className} style={{ width, aspectRatio: `${card.widthMm} / ${card.heightMm}` }} aria-hidden="true" />
  );
}
