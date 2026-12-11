/** Palettes de départ (couleurs originales, librement modifiables). */
export interface Palette {
  id: string;
  name: string;
  colors: string[];
}

export const BUILTIN_PALETTES: Palette[] = [
  {
    id: "identites",
    name: "Identités de couleur",
    colors: ["#F8F1D9", "#E9DFC0", "#1E6FB8", "#A8CBE8", "#1C1A1F", "#4A3F4F", "#C8352B", "#F0A08A", "#2E7D32", "#A5D6A7", "#D4AF37", "#B8B8BE"],
  },
  { id: "pastel", name: "Pastel", colors: ["#FFD1DC", "#FFE5B4", "#FFFACD", "#C1F0C1", "#B5EAEA", "#C9C9FF", "#E0BBE4", "#D9C5F0"] },
  { id: "neon", name: "Néon", colors: ["#FF00E5", "#00F0FF", "#39FF14", "#FFF000", "#FF3131", "#BC13FE", "#FF6EC7", "#0FF0FC"] },
  { id: "metal", name: "Métallique", colors: ["#D4AF37", "#C0C0C0", "#B87333", "#E5E4E2", "#8C7853", "#71706E", "#CD7F32", "#AA8C2C"] },
  { id: "ancien", name: "Ancien", colors: ["#F4E9D8", "#D8C3A5", "#A68A64", "#7F5539", "#582F0E", "#936639", "#B6AD90", "#414833"] },
  { id: "mono", name: "Monochrome", colors: ["#FFFFFF", "#E0E0E0", "#BDBDBD", "#9E9E9E", "#757575", "#424242", "#212121", "#000000"] },
];
