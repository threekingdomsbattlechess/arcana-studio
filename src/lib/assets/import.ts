/** Validation et lecture des images importées (côté navigateur). */
export const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const ACCEPT_ATTR = ".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml";

export function validateImageFile(file: { name: string; type: string; size: number }): string | null {
  const type = file.type || guessType(file.name);
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(type)) {
    return `Format non pris en charge pour « ${file.name} ». Formats acceptés : PNG, JPEG, WebP, SVG.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `« ${file.name} » dépasse la taille maximale de ${MAX_IMAGE_BYTES / 1024 / 1024} Mo.`;
  }
  if (file.size === 0) return `« ${file.name} » est vide.`;
  return null;
}

export function guessType(name: string): string {
  const ext = name.toLowerCase().split(".").pop();
  switch (ext) {
    case "png": return "image/png";
    case "jpg":
    case "jpeg": return "image/jpeg";
    case "webp": return "image/webp";
    case "svg": return "image/svg+xml";
    default: return "";
  }
}

export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Lecture du fichier impossible"));
    r.readAsDataURL(file);
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image illisible ou corrompue"));
    img.src = src;
  });
}
