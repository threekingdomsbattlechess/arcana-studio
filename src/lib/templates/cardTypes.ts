/** Familles de cartes et champs proposés par défaut (tous facultatifs et déplaçables). */
export interface CardTypeDef {
  id: string;
  name: string;
  typeLine: string;
  manaCost: boolean;
  stats: "none" | "pt" | "loyalty";
  flavor: boolean;
  /** Mise en page particulière */
  layout: "standard" | "saga" | "emblem" | "token" | "land" | "adventure" | "split" | "flip" | "class" | "battle" | "leveler" | "prototype";
  rules: string;
  doubleFaced?: boolean;
  /** Carte à l'horizontale (88 × 63 mm) */
  landscape?: boolean;
  /** Marque de face à gauche du titre (cartes recto verso) */
  marker?: "circle" | "triangle";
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
  { id: "dfc", name: "Carte recto verso (transformation)", typeLine: "Créature — Humain", manaCost: true, stats: "pt", flavor: false, layout: "standard", rules: "Au début de votre tour, transformez cette carte.", doubleFaced: true, marker: "circle" },
  { id: "mdfc", name: "Double face modale", typeLine: "Rituel", manaCost: true, stats: "none", flavor: false, layout: "standard", rules: "Piochez deux cartes.\n(Vous pouvez jouer l'une ou l'autre face.)", doubleFaced: true, marker: "triangle" },
  { id: "adventure", name: "Créature avec aventure", typeLine: "Créature — Chevalier", manaCost: true, stats: "pt", flavor: false, layout: "adventure", rules: "Vigilance" },
  { id: "split", name: "Carte scindée", typeLine: "Éphémère", manaCost: true, stats: "none", flavor: false, layout: "split", rules: "Infligez 3 blessures à n'importe quelle cible." },
  { id: "flip", name: "Carte retournée", typeLine: "Créature légendaire — Moine", manaCost: true, stats: "pt", flavor: false, layout: "flip", rules: "Quand vous avez lancé trois sorts ce tour-ci, retournez cette carte." },
  { id: "class", name: "Classe", typeLine: "Enchantement — Classe", manaCost: true, stats: "none", flavor: false, layout: "class", rules: "Les créatures que vous contrôlez ont la vigilance." },
  { id: "battle", name: "Bataille", typeLine: "Bataille — Siège", manaCost: true, stats: "loyalty", flavor: false, layout: "battle", rules: "Quand cette bataille arrive, créez un jeton 1/1.", landscape: true },
  { id: "leveler", name: "Créature à niveaux", typeLine: "Créature — Apprenti", manaCost: true, stats: "pt", flavor: false, layout: "leveler", rules: "Montée de niveau 2" },
  { id: "prototype", name: "Prototype", typeLine: "Artefact créature — Golem", manaCost: true, stats: "pt", flavor: false, layout: "prototype", rules: "Piétinement" },
  { id: "custom", name: "Entièrement personnalisée", typeLine: "Type libre", manaCost: false, stats: "none", flavor: false, layout: "standard", rules: "Texte libre." },
];

export function getCardType(id: string): CardTypeDef {
  return CARD_TYPES.find((t) => t.id === id) ?? CARD_TYPES[0]!;
}
