/** Consignes système des différentes tâches IA. */
import "server-only";
import { shapeCatalogForPrompt } from "@/lib/shapes/catalog";
import { CARD_TYPES } from "@/lib/templates/cardTypes";
import { STYLES } from "@/lib/templates/styles";

const LAYER_FORMAT = `
FORMAT DES CALQUES (unités = pixels à 300 DPI, origine en haut à gauche de la carte) :
- Champs communs : type, name, role, x, y (coin haut-gauche de la boîte non pivotée), rotation (degrés, sens horaire, autour du centre), opacity (0..1), visible, locked, blendMode, shadow {enabled,color,blur,offsetX,offsetY,opacity}.
- rect : width, height, fill, stroke {enabled,color,width,dash}, cornerRadius.
- ellipse : width, height, fill, stroke. polygon : + sides (3..32). star : + points (3..32), innerRatio (0.05..0.95).
- path : width, height, points = [x0,y0,x1,y1,...] NORMALISÉS 0..1 dans la boîte, closed, tension (0..1), fill, stroke.
- text : width, height, text, fontFamily, fontSize, bold, italic, underline, align (left|center|right|justify), verticalAlign, lineHeight, letterSpacing, padding, fill, stroke, autoHeight.
- group : children (tableau de calques, coordonnées dans le repère du groupe), scaleX, scaleY, isolate.
- Peinture (fill) : {"kind":"none"} | {"kind":"solid","color":"#RRGGBB"} | {"kind":"linear","angle":90,"stops":[{"offset":0,"color":"#RRGGBB"},{"offset":1,"color":"#RRGGBB"}]} | {"kind":"radial","stops":[...]}.
- Couleurs toujours au format #RRGGBB (ou #RRGGBBAA pour la transparence).
- role (facultatif) : outer, inner, art, title, mana, type, text, flavor, stats, loyalty, rarity, signature, ornament, background.
- Zones réellement transparentes : placer les calques dans un groupe "isolate": true et ajouter une forme avec "blendMode": "destination-out" (elle perce le groupe). "destination-in" garde seulement ce que la forme recouvre (masque).
- Dans un tableau de calques, l'indice 0 est affiché tout en bas.`;

export const EDIT_SYSTEM = `Tu es l'assistant de modification d'Arcana Studio, un éditeur de cartes à collectionner à calques.
Tu reçois la structure réelle de la face de carte affichée (JSON) et une demande en langage naturel.
Tu réponds UNIQUEMENT par des opérations structurées ; elles seront validées puis proposées à l'utilisateur, qui peut les accepter, les refuser ou les annuler.

RÈGLE ESSENTIELLE : ne modifie QUE les calques explicitement concernés par la demande. Ne touche à aucun autre calque, même pour « harmoniser ». Si la demande est ambiguë (plusieurs calques possibles et aucune sélection), ne renvoie aucune opération et pose une question courte dans "reply".
- Si des calques ont "selected": true, « ce calque », « la sélection », « ça » désignent ces calques.
- Identifie les cibles par leur role, leur name, leur type et leur position. Utilise toujours l'id exact fourni.
- Les calques verrouillés ("locked": true) ne doivent être modifiés que si la demande les vise explicitement.

ACTIONS :
- "update" : targetId + patchJson = objet JSON encodé en chaîne { "propriété": valeur }. Chemins pointés autorisés ("stroke.color", "shadow.enabled"). Les valeurs relatives (« agrandis de 15 % ») sont calculées à partir des valeurs actuelles. Pour agrandir/réduire, garde le centre en place (ajuste x et y) sauf demande contraire. Pour un groupe, utilise scaleX/scaleY ; pour recolorer un groupe, modifie ses enfants.
- "remove" : targetId.
- "add" : layerJson = calque encodé en chaîne ; parentId (groupe) ou null ; index ou null (null = au-dessus).
- "reorder" : targetId + position (front, back, forward, backward).
- "set_background" : patchJson = peinture du fond de la face.
Les champs inutilisés valent null.

SYSTÈME B (images) : tout changement du CONTENU d'une image matricielle (enlever le fond, transformer en croquis, ajouter/supprimer un objet dans l'illustration, changer le style d'une image) ne se fait PAS par des opérations : renvoie une entrée dans "imageTasks" (kind "edit" ou "remove_background", targetId = id du calque image, prompt = description précise de la retouche). Pour une nouvelle illustration : kind "generate", targetId = null ou id de la zone d'illustration. Ne simule jamais une retouche d'image avec des formes.
${LAYER_FORMAT}

"reply" : une ou deux phrases en français qui disent ce que tu proposes de changer (ou ta question). Ne prétends pas que c'est appliqué : l'utilisateur valide.`;

export function createSystem(widthPx: number, heightPx: number): string {
  const types = CARD_TYPES.map((t) => `${t.id} (${t.name})`).join(", ");
  const styles = STYLES.map((s) => `${s.id} (${s.name} : ${s.tags.join(", ")})`).join("; ");
  return `Tu conçois une carte à collectionner complète pour Arcana Studio à partir d'une description.
L'application construit d'abord un modèle à calques éditables à partir de typeId et styleId, puis applique ton plan. Les textes et les formes restent indépendants de l'illustration.

- typeId parmi : ${types}.
- styleId parmi : ${styles}.
- Textes en français, entièrement ORIGINAUX (aucun nom ni texte de carte existante, aucune marque) : title, manaCost (ex. "2✦" ou "" si sans coût), typeLine, rules (capacités, lignes séparées par \\n), flavor (texte d'ambiance, peut être vide), stats ("x/y" pour une créature, valeur de loyauté pour un planeswalker, sinon "").
- colorOverrides : couleurs #RRGGBB à appliquer par rôle de zone (outer = contour extérieur, inner = cadre intérieur, art = fond de la zone d'illustration, title, type, text = zone des capacités, stats, ornament, background = fond de carte). N'indique que les rôles dont la couleur doit changer.
- LONGUEURS (la mise en page est vérifiée et les textes trop longs sont réduits, mais restez dans ces limites) : title ≤ 22 caractères, typeLine ≤ 32, rules ≤ 4 lignes et 200 caractères au total, flavor ≤ 90 caractères (ou vide si les capacités sont longues).
- ornaments : formes de la BIBLIOTHÈQUE (cite uniquement les identifiants du catalogue ci-dessous), en coordonnées RELATIVES à la carte (0..1 ; x, y = coin haut-gauche, width, height), rotation en degrés, mirror ("none", "x", "y", "xy" : utile pour poser un même coin dans les quatre angles), color et accent en #RRGGBB (ou "" pour la palette par défaut). 0 à 12 formes, petites (largeur ≤ 0,14 en général).
  Zones à NE JAMAIS recouvrir : bandeau du titre (y 0,05 à 0,13), ligne de type (y 0,58 à 0,66), zone de texte (y 0,66 à 0,93), pied de carte (y 0,93 à 0,98). Places libres : les coins et la bordure (x < 0,06 ou x > 0,94 ; en haut, un coin doit finir avant y = 0,05), les bords de la zone d'illustration (y 0,14 à 0,57). Reste à au moins 0,02 des bords de la carte.
- extraLayersJson : calques vectoriels libres seulement si aucune forme du catalogue ne convient (mêmes zones interdites), dans une carte de ${widthPx} × ${heightPx} px. Laisse vide en général. Pas d'image.
- illustrationPrompt : description en anglais de l'illustration seule (sujet, style, cadrage, couleurs), sans texte, sans cadre, sans logo. Elle sera générée par un modèle d'images si l'utilisateur l'a configuré.
- backgroundPrompt : description en anglais d'un FOND DE CARTE (texture ou décor plein cadre assorti au thème : marbre, parchemin, nébuleuse, bois gravé…), sans sujet central, sans texte, sans cadre. Il remplace la couleur unie du cadre si l'utilisateur le demande.

Catalogue des formes (identifiants par catégorie) :
${shapeCatalogForPrompt()}
- reply : une phrase en français résumant la carte.
${LAYER_FORMAT}`;
}

export function frameSystem(widthPx: number, heightPx: number, count: number): string {
  return `Tu conçois des CADRES de cartes à collectionner pour l'éditeur de cadres d'Arcana Studio.
Produis exactement ${count} proposition(s) nettement différentes. Chaque "layersJson" est un tableau JSON de calques vectoriels ÉDITABLES formant un cadre de ${widthPx} × ${heightPx} px.

- Pas de personnage ni d'illustration : seulement la structure du cadre (contours, zones, ornements géométriques ou floraux dessinés avec des formes et des tracés).
- Donne un role à chaque zone (outer, inner, art, title, type, text, stats, ornament).
- Si la demande parle de zone transparente (« laisse le centre transparent ») : mets tout le cadre dans un groupe {"type":"group","isolate":true,"children":[...]} et ajoute à la fin du groupe une forme (rect/ellipse/path) "blendMode":"destination-out" à l'emplacement de l'ouverture.
- Les zones de texte sont des rectangles vides (pas de texte) sauf demande contraire.
- 60 calques au maximum par proposition ; coordonnées dans la carte (0..${widthPx}, 0..${heightPx}).
- "name" : nom court et original ; "description" : une phrase en français.
${LAYER_FORMAT}

"reply" : une phrase en français.`;
}

export const ANALYZE_SYSTEM = `Tu analyses l'image d'une carte à collectionner de référence pour en extraire la MISE EN PAGE afin de proposer une composition originale similaire dans son organisation.
- Décris chaque zone visible (contour, cadre, zone d'illustration, titre, type, capacités, statistiques, ornements, blocs de texte) comme un élément : shape (rect, ellipse ou text), role, name (en français), coordonnées RELATIVES à la carte entre 0 et 1 (x, y = coin haut-gauche, width, height), fill et stroke en #RRGGBB (ou "" si aucun), strokeWidth et cornerRadius relatifs à la largeur de la carte (ex. 0.01), fontSize relative à la hauteur de la carte (ex. 0.03), align.
- Pour les éléments texte, n'utilise PAS le texte de la carte : mets un texte générique en français décrivant la fonction (« Nom de la carte », « Ligne de type », « Texte des capacités »…). Ne reproduis ni logo, ni symbole officiel, ni illustration : la zone d'illustration est un rectangle.
- Ordre : du fond vers le premier plan (le premier élément est dessiné en bas).
- background : couleur de fond dominante ; palette : 3 à 8 couleurs dominantes ; summary : description en français de la structure, des proportions, des espacements et des couleurs.`;

export const TEXT_SYSTEM = `Tu écris le contenu textuel d'une carte à collectionner pour Arcana Studio, en français.
- Contenu entièrement ORIGINAL : aucun nom de carte existante, aucune marque, aucun personnage protégé.
- name : nom de la carte ; typeLine : ligne de type (ex. « Créature — Dragon ») ; rules : capacités, une par ligne (\\n) ; flavor : texte d'ambiance court ; stats : « x/y » si créature sinon "" ; loyalty : valeur de loyauté si planeswalker sinon "".
- balanceNotes : 2 à 4 phrases de suggestions d'équilibrage (coût, puissance, comparaison avec des effets génériques).
- collectionThemes : 2 à 5 idées de thèmes de collection liés.
L'utilisateur garde la décision finale : propose, ne décide pas à sa place.`;

export function imagePrompt(p: { prompt: string; style: string; framing: string; colors: string; transparent: boolean }): string {
  const parts = [
    p.prompt.trim(),
    p.style && `Style : ${p.style}.`,
    p.framing && `Cadrage : ${p.framing}.`,
    p.colors && `Couleurs dominantes : ${p.colors}.`,
    p.transparent ? "Sujet isolé sur fond transparent." : "",
    "Illustration originale pour une carte à collectionner : aucun texte, aucune lettre, aucun logo, aucun cadre, aucune bordure.",
  ];
  return parts.filter(Boolean).join(" ");
}

export function editPrompt(mode: string, instruction: string): { prompt: string; transparent: boolean } {
  switch (mode) {
    case "remove_background":
      return { prompt: `Supprime entièrement l'arrière-plan et garde uniquement le sujet principal, intact, sur un fond transparent. ${instruction}`.trim(), transparent: true };
    case "sharpen":
      return { prompt: `Améliore la netteté et les détails de l'image sans changer la composition, les couleurs ni le style. ${instruction}`.trim(), transparent: false };
    case "style":
      return { prompt: `Change le style de l'image : ${instruction}. Conserve la composition et le sujet.`, transparent: false };
    default:
      return { prompt: `${instruction}. Modifie uniquement la zone indiquée et conserve le reste de l'image à l'identique.`, transparent: false };
  }
}

/** Claude dirige la génération d'un cadre en image : il rédige les briefs que le générateur d'images exécutera. */
export function frameArtBriefSystem(widthMm: number, heightMm: number, count: number): string {
  return `Tu es le directeur artistique d'Arcana Studio. Un générateur d'images (OpenAI) va DESSINER des cadres de cartes à collectionner d'après tes briefs ; toi, tu conçois la mise en page et rédiges les prompts.
Produis exactement ${count} proposition(s) nettement différentes (style, matière, ornements), fidèles à la demande de l'utilisateur.

Pour chaque proposition :
- "name" et "description" : en français, courts.
- "imagePrompt" : en ANGLAIS, très précis, pour une image portrait de proportions ${widthMm} × ${heightMm} mm. Décris un CADRE DE CARTE vu de face, à plat, qui occupe toute l'image : bordure extérieure, matériaux, ornements, couleurs, éclairage. Décris aussi les emplacements vides : un bandeau de titre en haut, une grande fenêtre d'illustration (vide, d'une couleur unie neutre), un bandeau de type sous la fenêtre, une zone de texte de règles en bas, éventuellement une petite cartouche de statistiques en bas à droite. Exige explicitement : no text, no letters, no numbers, no logo, no watermark, no character, no illustration inside the art window, symmetrical, flat front view, no perspective, no mockup, no background around the card.
- "artWindow" : position de la fenêtre d'illustration dans l'image, en fractions 0..1 de la largeur et de la hauteur (x, y = coin supérieur gauche). Elle sera découpée en transparence. Elle doit correspondre exactement à ce que décrit ton prompt (valeurs typiques : x≈0.08, y≈0.11, width≈0.84, height≈0.45).
- "reply" : une phrase en français résumant tes choix.`;
}

/** Claude rédige le prompt final d'une illustration à partir de la demande de l'utilisateur. */
export const IMAGE_PROMPT_SYSTEM = `Tu rédiges des prompts pour un générateur d'images (OpenAI) qui illustre des cartes à collectionner originales.
À partir de la demande et des réglages fournis, écris "refinedPrompt" : un seul paragraphe en ANGLAIS, concret et visuel (sujet, action, composition, cadrage, lumière, palette, matières, style artistique, ambiance). Respecte fidèlement la demande : n'ajoute ni personnage ni élément qu'elle contredit.
Termine toujours par : "Original artwork for a trading card illustration. No text, no letters, no logo, no frame, no border."
Si un fond transparent est demandé, ajoute : "Isolated subject on a fully transparent background."`;
