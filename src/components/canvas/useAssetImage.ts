"use client";
import { useEffect, useState } from "react";

const cache = new Map<string, HTMLImageElement>();

/** Charge (et met en cache) l'élément image d'une data URL. */
export function useAssetImage(src: string | undefined): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(() => (src ? (cache.get(src) ?? null) : null));
  useEffect(() => {
    if (!src) {
      setImg(null);
      return;
    }
    const cached = cache.get(src);
    if (cached) {
      setImg(cached);
      return;
    }
    let alive = true;
    const el = new window.Image();
    el.onload = () => {
      cache.set(src, el);
      if (alive) setImg(el);
    };
    el.src = src;
    return () => {
      alive = false;
    };
  }, [src]);
  return img;
}

/** Précharge une image dans le cache (rendu hors écran synchrone ensuite). */
export function primeImage(src: string): Promise<void> {
  if (cache.has(src)) return Promise.resolve();
  return new Promise((resolve) => {
    const el = new window.Image();
    el.onload = () => {
      cache.set(src, el);
      resolve();
    };
    el.onerror = () => resolve();
    el.src = src;
  });
}
