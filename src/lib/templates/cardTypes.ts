/** Familles de cartes et champs proposés par défaut (tous facultatifs et déplaçables). */
export interface CardTypeDef {
  id: string;
  name: string;
  typeLine: string;
  manaCost: boolean;
  stats: "none" | "pt" | "loyalty";
  flavor: boolean;
  /** Mise en page particulière */
  layout: "standard" | "saga" | "emblem" | "token" | "land";
  rules: string;
  doubleFaced?: boolean;
}

export const CARD_TYPES: CardTypeDef[] = [
  { id: "creature", name: "Créature", typeLine: "Créature — Esprit", manaCost: true, stats: "pt", flavor: true, layout: "standard", rules: "Vol\nQuand cette créature arrive, piochez une carte." },
  { id: "land", name: "Terrain", typeLine: "Terrain", manaCost: false, stats: "none", flavor: false, layout: "land", rules: "Engagez : ajoutez une ressource de votre choix." },
  { id: "artifact", name: "Artefact", typeLine: "Artefact", manaCost: true, stats: "none", flavor: true, layout: "standard", rules: "Engagez : regardez la carte du dessus de votre bibliothèque." },
  { id: "enchantment", name: "Enchantement", typeLine: "Enchantement", manaCost: true, stats: "none", flavor: true, layout: "standard", rules: "Au début de votre tour, gagnez 1 point de vie." },
  { id: "instant", name: "Éphémère", typeLine: "Éphémère", manaCost: true, stats: "none", flavor: true, layout: "standard", rules: "Contrecarrez le sort ciblé." },
  { id: "sorcery", name: "Rituel", typeLine: "Rituel", manaCost: true, stats: "none", flavor: true, layout: "standard", rules: "Chaque joueur pioche deux cartes." },
  { id: "planeswalker", name: "Planeswalker", typeLine: "Planeswalker — Voyageur", manaCost: true, stats: "loyalty", flavor: false, layout: "standard", rules: "+1 : Piochez une carte.\n−2 : Créez un jeton 1/1.\n−7 : Vous gagnez un emblème." },
  { id: "saga", name: "Saga", typeLine: "Enchantement — Saga", manaCost: true, stats: "none", flavor: false, layout: "saga", rules: "I — Piochez une carte.\nII — Chaque adversaire défausse une carte.\nIII — Revenez au début." },
  { id: "equipment", name: "Équipement", typeLine: "Artefact — Équipement", manaCost: true, stats: "none", flavor: true, layout: "standard", rules: "La créature équipée gagne +2/+0.\nÉquipement 2" },
  { id: "vehicle", name: "Véhicule", typeLine: "Artefact — Véhicule", manaCost: true, stats: "pt", flavor: false, layout: "standard", rules: "Piétinement\nPilotage 2" },
  { id: "token", name: "Jeton", typeLine: "Créature jeton — Esprit", manaCost: false, stats: "pt", flavor: false, layout: "token", rules: "Vol" },
  { id: "emblem", name: "Emblème", typeLine: "Emblème", manaCost: false, stats: "none", flavor: false, layout: "emblem", rules: "Les créatures que vous contrôlez gagnent +1/+1." },
  { id: "dfc", name: "Carte recto verso", typeLine: "Créature — Humain", manaCost: true, stats: "pt", flavor: false, layout: "standard", rules: "Au début de votre tour, transformez cette carte.", doubleFaced: true },
  { id: "custom", name: "Entièrement personnalisée", typeLine: "Type libre", manaCost: false, stats: "none", flavor: false, layout: "standard", rules: "Texte libre." },
];

export function getCardType(id: string): CardTypeDef {
  return CARD_TYPES.find((t) => t.id === id) ?? CARD_TYPES[0]!;
}
