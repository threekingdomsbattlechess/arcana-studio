/** Validation des images reçues (miniatures, avatars) : type réel vérifié par signature, taille limitée. */
import "server-only";
import { invalid } from "./errors";

const SIGNATURES: { mime: string; test: (b: Buffer) => boolean }[] = [
  { mime: "image/png", test: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/jpeg", test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/webp", test: (b) => b.length > 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" },
];

export function decodeImageDataUrl(dataUrl: string, maxBytes: number, what: string): { mime: string; data: Buffer } {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw invalid(`${what} : image PNG, JPEG ou WebP attendue.`);
  const data = Buffer.from(m[2]!, "base64");
  if (data.length > maxBytes) throw invalid(`${what} trop volumineuse (${Math.round(maxBytes / 1024)} Ko maximum).`);
  const sig = SIGNATURES.find((s) => s.test(data));
  if (!sig) throw invalid(`${what} : le contenu n'est pas une image PNG, JPEG ou WebP valide.`);
  return { mime: sig.mime, data };
}
