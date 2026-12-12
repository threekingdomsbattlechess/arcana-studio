# Arcana Studio — Phases 1 à 5 : éditeur, cadres et modèles, IA, communauté, collections et sauvegarde en ligne

Éditeur web de cartes à collectionner (format inspiré des cartes à jouer de type « trading card game »).
Cette livraison couvre **les phases 1 à 5** du cahier des charges : l'éditeur à calques (phase 1), l'éditeur
de cadres, les masques, les modèles et styles, la bibliothèque personnelle, le recto/verso et l'export avancé (phase 2),
l'assistant IA (phase 3), les comptes et la communauté de cadres avec votes, modération et noms automatiques (phase 4),
puis la finalisation (phase 5) : plusieurs cartes par projet et collections, export multiple, sauvegarde en ligne
avec révisions, sécurité et accessibilité renforcées, image Docker et guide de déploiement (`DEPLOIEMENT.md`).

- Interface entièrement en français, thème sombre par défaut et thème clair.
- Sans configuration IA, aucune donnée ne quitte votre machine : tout reste dans le navigateur (IndexedDB) ou dans vos fichiers.
- Avec l'IA configurée, seules les demandes IA partent vers les fournisseurs choisis, **via le serveur de l'application** (les clés ne sont jamais dans le navigateur) : la structure de la face de carte pour l'assistant, l'image concernée pour la retouche ou l'analyse.
- La communauté (comptes, propositions, votes) utilise une base **PostgreSQL** que vous configurez (`DATABASE_URL`). Sans elle, la communauté est signalée « non configurée » et tout le reste fonctionne. Vos projets et votre bibliothèque personnelle restent dans le navigateur : seuls un cadre que vous **proposez** et un projet que vous **enregistrez en ligne** sont envoyés au serveur.

## Installation et lancement

Prérequis : **Node.js 20 ou plus récent** (testé avec Node 22) et npm.

```bash
npm install
npm run dev          # développement : http://localhost:3000
# ou
npm run build && npm start   # version optimisée : http://localhost:3000
```

L'éditeur fonctionne **sans aucune variable d'environnement**. Pour activer l'IA, voir « Configurer l'IA » ; pour les comptes et la communauté, voir « Configurer la communauté ».

## Configurer l'IA (phase 3)

1. Copiez `.env.example` en `.env.local` (ce fichier est ignoré par git ; ne le partagez jamais).
2. Renseignez vos propres clés :
   - `ANTHROPIC_API_KEY` : modèle conversationnel Claude (assistant, modifications, création de cartes et de cadres, analyse de références, textes). Clé à créer dans la console Claude (platform.claude.com). Modèle par défaut : `claude-opus-5-5` (modifiable avec `ANTHROPIC_MODEL`). Si la console refuse avec « This API key is not scoped to a workspace », votre clé est rattachée à l'organisation : ajoutez `ANTHROPIC_WORKSPACE_ID` (identifiant `wrkspc_…`, colonne ID de la page Paramètres → Workspaces de la console) ou créez une clé dans un workspace.
   - `OPENAI_API_KEY` : génération et retouche d'images (API Images d'OpenAI). Modèle par défaut : `gpt-image-2.5-sunburst` (modifiable avec `OPENAI_IMAGE_MODEL`).
   - Les deux sont indépendantes : avec une seule, l'autre partie est simplement signalée « indisponible ».
3. Si le serveur est accessible par d'autres personnes, définissez `AI_ACCESS_CODE` : chaque navigateur devra saisir ce code (Paramètres → Code d'accès IA) avant d'utiliser l'IA. Les requêtes sont aussi limitées par adresse IP (`AI_RATE_LIMIT_PER_MINUTE`, 20 par défaut).
4. Redémarrez le serveur (`npm run dev` ou `npm start`). Le panneau « Assistant IA » affiche l'état réel de chaque fonction (fournisseur et modèle, ou ce qui manque).

Alternative pour la conversation : `AI_CHAT_PROVIDER=openai` avec `OPENAI_API_KEY` et `OPENAI_CHAT_MODEL` (nom exact du modèle, aucun n'est imposé).
Les appels aux fournisseurs sont facturés par eux sur votre compte : la génération et la retouche d'images ne partent qu'après un clic explicite.

## Configurer la communauté (phase 4)

1. **Une base PostgreSQL 13 ou plus récente.** Au choix :
   - en local avec Docker : modifiez le mot de passe dans `docker-compose.yml`, puis `docker compose up -d` ;
   - un PostgreSQL déjà installé (créez une base et un utilisateur dédiés) ;
   - un service hébergé (Supabase, Neon, Scaleway, OVHcloud… : utilisez la chaîne de connexion PostgreSQL qu'il fournit ; seule la base est utilisée, pas leur authentification).
2. Dans `.env.local`, renseignez **votre** chaîne de connexion : `DATABASE_URL=postgres://utilisateur:motdepasse@hote:5432/base` (voir `.env.example`, aucun identifiant n'est fourni).
3. Créez les tables : `DATABASE_URL=… npm run db:migrate` (les migrations SQL sont dans `db/migrations`, appliquées une seule fois chacune).
4. Redémarrez le serveur, créez votre compte dans l'application (bouton Profil), puis donnez-vous le rôle de modérateur :
   `DATABASE_URL=… npm run db:role -- VotrePseudo moderator` (ou `admin`).
5. Facultatif : `COMMUNITY_MODERATION=auto` pour valider automatiquement au 20e vote quand aucun signalement n'est ouvert (par défaut, un modérateur valide chaque cadre), `COMMUNITY_MIN_ACCOUNT_AGE_HOURS` pour n'accepter que les votes de comptes d'un certain âge, limites `AUTH_RATE_LIMIT_PER_MINUTE` et `COMMUNITY_RATE_LIMIT_PER_MINUTE`.

En production, servez l'application en **HTTPS** (le cookie de session devient alors `Secure` automatiquement, ou forcez `COOKIE_SECURE=true`) et sauvegardez la base régulièrement (`scripts/backup.sh`). Le guide complet (Docker, proxy HTTPS, sauvegardes, mises à jour) est dans **`DEPLOIEMENT.md`**.

## Configurer la sauvegarde en ligne et l'e-mail (phase 5)

- La sauvegarde en ligne utilise la même base et les mêmes comptes que la communauté : rien de plus à configurer après `npm run db:migrate` (les migrations `002` et `003` créent les tables). Limites réglables : `CLOUD_MAX_PROJECT_MB` (20), `CLOUD_QUOTA_MB` (200 par compte), `CLOUD_MAX_PROJECTS` (100), `CLOUD_REVISIONS` (20).
- Réinitialisation du mot de passe par e-mail : renseignez `SMTP_URL` (serveur d'envoi de **votre** fournisseur), `MAIL_FROM` et `APP_URL` (adresse publique, utilisée dans le lien). Sans ces trois variables, l'application l'indique (« non configurée ») au lieu de proposer un bouton qui ne marcherait pas.
- `ENABLE_HSTS=true` une fois le HTTPS en place.

## Répartition Claude / OpenAI et suivi des coûts

Quand les deux clés sont présentes, chaque tâche va au fournisseur le plus adapté :

| Tâche | Qui |
|---|---|
| Assistant (modifications de calques), création de carte (structure, textes, couleurs), analyse d'image, textes, cadres vectoriels | Claude |
| Illustrations, textures, ornements, retouches, suppression de fond | OpenAI (gpt-image) |
| Illustration avec « Prompt rédigé par Claude » (activé par défaut) | Claude rédige le prompt, OpenAI dessine |
| Cadre « Image détaillée » (par défaut si OpenAI est configuré) | Claude conçoit la mise en page et un brief par proposition, OpenAI dessine ; la fenêtre d'illustration est découpée en transparence |
| Création de carte avec illustration | Claude conçoit la carte et le prompt, OpenAI dessine l'illustration |

Cadre image ou vectoriel : l'image est bien plus riche (matières, lumière, gravures) mais ne se modifie pas forme par forme et dépend de la résolution (1024 × 1536) ; le vectoriel reste entièrement éditable et net à toute taille, avec un rendu plus géométrique.

**Mise en page vérifiée** : chaque carte créée par l'IA passe par `src/lib/layout/fit.ts` (texte mesuré par Konva) : titre, type, statistiques et pied de carte réduits pour tenir sur une ligne ; capacités et ambiance réduites ensemble et placées sans chevauchement au-dessus de la zone de statistiques ; ornements ramenés dans les marges, ou retirés s'ils masquent un texte. Les corrections sont listées avant ouverture. Bouton « Vérifier la mise en page » dans le panneau IA pour n'importe quelle carte (annulable).

**Bibliothèque de formes** : 407 formes vectorielles originales (`src/lib/shapes`) — symboles, étoiles, gemmes, rosaces, coins, séparateurs, pastilles et blasons, cartouches, motifs — insérables depuis l'outil « Bibliothèque de formes » (recherche, couleurs) en calques éditables. Claude les cite par identifiant (`ornaments` du plan de création).

**Fonds de carte** : option « Générer aussi le fond de carte » à la création (Claude rédige le prompt, OpenAI dessine) et usage « Fond de carte » dans la génération d'images. Le fond est posé sous les zones et les textes et enregistré dans « Ma bibliothèque → Images », où le bouton « Comme fond » le réutilise sur n'importe quelle carte.

**Suivi des coûts** (avec DATABASE_URL) : chaque appel enregistre les jetons facturés que renvoie l'API (table `ai_usage`, migration 004, créée automatiquement au premier appel si besoin) et son coût estimé aux tarifs publics (`src/server/ai/pricing.ts` ; modèle inconnu = « tarif inconnu », non compté). L'administrateur voit dans le panneau IA le solde estimé et, en cliquant dessus, la fenêtre « Consommation IA » : il y saisit le crédit affiché dans la console du fournisseur ; le solde = crédit − coûts enregistrés depuis. Ni Anthropic ni OpenAI ne fournissent d'API publique de solde : le chiffre exact reste celui de leur console.

## Site privé (accès réservé au propriétaire)

Avec `SITE_ACCESS=private` et `SITE_ADMIN_EMAIL=<votre adresse>` (base PostgreSQL requise) :
- tout visiteur non connecté, ou connecté avec un autre compte, voit seulement une page de connexion (`/acces-prive`) ;
- toutes les routes API sont refusées (code 403 `site_private`), y compris les routes IA : personne d'autre ne peut consommer vos crédits ;
- les inscriptions sont fermées, sauf pour l'adresse `SITE_ADMIN_EMAIL` ; ce compte devient automatiquement administrateur à l'inscription ou à la prochaine connexion (un compte déjà nommé administrateur avec `npm run db:role` est aussi admis).

Pour rouvrir le site : `SITE_ACCESS=public` (ou supprimez la variable), puis redémarrez l'application.

### Navigateurs

Chrome, Edge, Firefox et Safari récents. La pipette de couleur utilise l'API `EyeDropper`, disponible
uniquement dans Chrome et Edge (le bouton est désactivé ailleurs). L'interface vise l'ordinateur et la tablette
en paysage (≥ 1024 px de large).

## Tests

```bash
npm run typecheck    # TypeScript strict
npm test             # 112 tests unitaires et d'intégration (Vitest) : opérations, historique, format et migrations, collections, export multiple, couleurs, magnétisme, modèles, bibliothèque, IA, communauté, sauvegarde en ligne, sécurité des comptes
npm run test:e2e     # 44 scénarios de bout en bout dans un vrai navigateur (Playwright), dont audit d'accessibilité axe-core
```

Les tests de bout en bout construisent l'application, la lancent sur le port 3210 et pilotent **Google Chrome
installé**. Sans Chrome : `npx playwright install chromium` puis `E2E_CHANNEL=bundled npm run test:e2e`.
Ils vérifient l'état réel du document en téléchargeant le fichier de projet, et les exports en lisant les pixels du PNG.
Pour les tests IA, ils démarrent aussi un **faux fournisseur** local (port 3399, variable `MOCK_AI_PORT`, fichier `e2e/mock-ai/server.mjs`) et une seconde instance de l'application branchée dessus (port 3211, soit `E2E_PORT` + 1). Ce faux fournisseur sert uniquement aux tests : il n'est jamais utilisé par l'application en usage normal.

**Tests de la communauté : un vrai PostgreSQL.** `npm test` et `npm run test:e2e` démarrent chacun un PostgreSQL **temporaire et jetable**
(`scripts/pg-temp.mjs` : `initdb` dans un dossier temporaire, migrations, suppression à la fin) avec les binaires PostgreSQL installés
sur la machine (trouvés via `PG_BIN`, `pg_config` ou `/usr/lib/postgresql/<version>/bin`). Ports utilisés : 55433 (Vitest, `PG_TEMP_PORT`)
et 55434 (Playwright, `E2E_PG_PORT`), plus une troisième instance de l'application sur le port 3212 (`E2E_PORT` + 2).
Vous pouvez aussi pointer vers un serveur existant avec `TEST_DATABASE_URL` (Vitest y crée puis supprime une base par fichier de test).
Sans PostgreSQL, les tests de la communauté de Vitest sont **ignorés et signalés** (pas comptés comme réussis). En root (conteneurs), PostgreSQL refuse de démarrer : définissez `PG_RUN_AS=<utilisateur non root>`.
Les tests de réinitialisation du mot de passe utilisent un **serveur SMTP de test local** (`test/smtp.ts`) qui garde les messages en mémoire : aucun e-mail réel n'est envoyé.

### Tests d'acceptation « Éditeur » du cahier des charges (§23)

| # | Test | Statut | Fichier |
|---|------|--------|---------|
| 1 | Créer une carte vierge | ✅ automatisé | `e2e/editor.spec.ts` |
| 2 | Ajouter un cadre et trois zones de texte | ✅ automatisé (dessin à la souris) | idem |
| 3 | Déplacer chaque élément indépendamment | ✅ automatisé (souris + champ X) | idem |
| 4 | Modifier uniquement le contour extérieur | ✅ automatisé (tous les autres calques vérifiés identiques) | idem |
| 5 | Importer une image et la recadrer | ✅ automatisé (recadrage non destructif, pixels vérifiés) | idem |
| 6 | Ajouter une région transparente | ✅ automatisé (alpha = 0 dans le PNG, pas du blanc) | idem |
| 7 | Modifier les couleurs | ✅ automatisé | idem |
| 8 | Annuler puis rétablir | ✅ automatisé (boutons et raccourcis) | idem |
| 9 | Enregistrer le projet | ✅ automatisé | idem |
| 10 | Réouvrir le projet avec tous les calques intacts | ✅ automatisé (rechargement de la page, comparaison complète) | idem |
| 11 | Exporter une carte en PNG | ✅ automatisé (744 × 1039 px à 300 DPI, 1488 × 2079 à 600 DPI) | idem |
| 12 | Exporter un fond avec transparence correcte | ✅ automatisé | idem |

Autres scénarios automatisés (`e2e/interactions.spec.ts`) : redimensionnement et rotation par les poignées,
sélection au lasso, groupe/dissociation, duplication, copier/coller, calque verrouillé, ordre d'affichage,
repère tiré depuis la règle, tracé libre vectoriel, thème clair, autosauvegarde et récupération, import/export du fichier de projet.

Scénarios phase 2 (`e2e/phase2.spec.ts`), vérifiés sur les fichiers réellement produits :

| Scénario | Ce qui est vérifié |
|---|---|
| Modèle Créature × Pastel | les champs (titre, coût, type, capacités, force/endurance) sont des calques éditables avec leur rôle |
| Recto/verso | ajout d'un verso, édition séparée des deux faces, export PNG des deux faces et PDF de 2 pages |
| Éditeur de cadres | ouvertures **réellement transparentes** (alpha = 0 dans le PNG), enregistrement en bibliothèque, application sur une carte, l'original reste inchangé, export/import du fichier de cadre, recherche |
| Masque | la forme du dessus découpe uniquement le groupe (pixels vérifiés) |
| Export avancé | SVG vectoriel valide, fond perdu (815 × 1110 px à 300 DPI pour 3 mm), planche A4 de 12 copies sur 2 pages |
| Variante d'un cadre | nouvelle ressource « Variante de … », l'original est conservé, une mise à jour crée une version restaurable |

### Tests d'acceptation « Intelligence artificielle » (§23)

**Important :** aucune clé réelle n'était disponible pour cette livraison. Les tests IA tournent contre un **faux fournisseur local**
(`e2e/mock-ai/server.mjs`, utilisé uniquement par les tests) qui parle les mêmes protocoles HTTP qu'Anthropic et qu'OpenAI.
Ils prouvent que tout le parcours de l'application fonctionne réellement (interface → route serveur → SDK/adaptateur →
validation → opérations → rendu et export). Ils ne prouvent **pas** la qualité des réponses d'un vrai modèle : celle-ci
dépend du fournisseur et devra être vérifiée avec vos clés. Le faux fournisseur n'est jamais utilisé par l'application elle-même.

| # | Test | Statut | Fichier |
|---|------|--------|---------|
| 13 | Changer la couleur d'un seul calque par l'IA | ✅ automatisé (faux fournisseur) | `e2e/ai.spec.ts` |
| 14 | Les autres calques restent inchangés | ✅ automatisé (comparaison complète du fichier de projet) | idem |
| 15 | Générer une illustration et l'importer | ✅ automatisé (2 variantes, placée dans la zone d'illustration) | idem |
| 16 | Modifier une zone sélectionnée | ✅ automatisé (masque transmis, seule la zone change, original conservé et restaurable) | idem + `src/server/ai/server.test.ts` |
| 17 | Annuler une proposition de l'IA | ✅ automatisé (refus, annulation, historique, proposition invalide rejetée) | idem |
| 18 | Créer un cadre avec l'IA | ✅ automatisé (3 propositions, ouverture dans l'éditeur de cadres) | idem |
| 19 | Les parties reconstruites sont éditables | ✅ automatisé (calques vectoriels modifiés, ouverture transparente à l'export) | idem |
| 20 | Utiliser l'éditeur sans API IA | ✅ automatisé (fonctions signalées indisponibles, édition normale, routes en 503) | `e2e/sans-api.spec.ts` |

Également testés : création complète d'une carte (8.1), analyse d'une référence (8.6), textes (8.7), suppression du fond
proposée par l'assistant et traitée par le système B, code d'accès, limitation de débit, refus d'images au contenu falsifié,
clé refusée par le fournisseur (message clair, aucun faux résultat).

### Tests d'acceptation « Communauté » (§23)

Tous sont vérifiés **deux fois** : au niveau du serveur sur un vrai PostgreSQL (`src/server/community/community.test.ts`)
et dans un vrai navigateur (`e2e/community.spec.ts`, où les votants supplémentaires sont créés par l'API HTTP publique de l'application).

| # | Test | Statut |
|---|------|--------|
| 21 | Soumettre un cadre | ✅ depuis l'éditeur de cadres (« Proposer mon cadre à la communauté ») : version figée, données éditables, miniature rendue, pseudonyme, statut « En attente de votes » |
| 22 | Il apparaît dans les propositions | ✅ galerie « Cadres à voter », absent des cadres validés |
| 23 | Le créateur ne peut pas voter | ✅ bouton désactivé et refus serveur (403) |
| 24 | Pas deux votes positifs d'un même compte | ✅ clé unique (cadre, compte) ; envois répétés, simultanés et actualisation de la page : un seul vote |
| 25 | Retrait et changement de vote | ✅ positifs et négatifs comptés séparément |
| 26 | À 19 votes positifs : pas de validation | ✅ 19 positifs + 4 négatifs → « En attente » ; compteur mis à jour sans recharger la page |
| 27 | À 20 votes positifs valides : seuil atteint | ✅ passage en modération, notifications aux paliers 5, 10, 15, 19, 20 (une seule fois chacun) |
| 28 | Modération avant publication | ✅ non public avant décision ; validation impossible sous 20 votes ; refus avec motif notifié |
| 29 | 1er cadre validé = « Pseudo » | ✅ |
| 30 | 2e = « Pseudo+01 » | ✅ |
| 31 | 3e = « Pseudo+02 » | ✅ (et +03, +10, +100 testés unitairement) |
| 32 | Les refus ne consomment pas de numéro | ✅ |
| 33 | Deux validations simultanées sans doublon | ✅ 4 validations en parallèle par deux modérateurs → « Pseudo », +01, +02, +03, tous distincts ; double validation du même cadre → une seule réussit. Le test échoue bien si l'on retire le verrou de transaction (vérifié) |
| 34 | Tout utilisateur peut utiliser un cadre publié | ✅ « Utiliser ce cadre » ajoute une copie éditable à la carte (lecture possible même sans compte) |
| 35 | L'utilisation ne modifie pas l'original | ✅ données publiées identiques avant/après ; aucune route de modification (405) |
| 36 | Une variante est soumise à un nouveau vote | ✅ nouvelle proposition à 0 vote, référence et crédit au cadre d'origine ; copie identique ou quasi identique refusée |

Également testés : pseudonymes uniques et jamais réutilisables, changement de pseudonyme (noms publiés stables, numérotation continue),
statut validé définitif même si un votant veut retirer son vote, retrait de publication (le numéro reste consommé), signalement unique,
retrait d'une proposition par son créateur, modération automatique, protection anti-CSRF, refus des requêtes non connectées,
communauté signalée « non configurée » sans base de données.

## Trois espaces : Accueil, Créer, Atelier

La barre du haut passe d'un espace à l'autre (l'iframe de « Créer » reste chargée : la carte en cours n'est pas perdue).

- **Accueil** : tableau de bord. Les deux espaces, les cartes rapides récentes, les points de départ de l'Atelier et les projets récents.
- **Créer** (création rapide, ancienne « Forge de cartes ») : page statique `public/forge/index.html`, affichée dans une iframe de même origine.
  - Rendu canvas en direct, 10 mises en page, double face, mana hybride et phyrexian.
  - 1000 modèles de cadres classés (8 catégories × 10 familles de couleurs), 100 motifs, 100 dégradés, 100 formes de barres, bibliothèque de cadres (export/import .json).
  - Cadres dessinés par l'IA : route `POST /api/ai/forge-frame` (même fournisseur, même code d'accès et même limite de débit que les autres routes IA).
  - Symboles d'extension de Three Kingdoms Battle Chess (25 rôles, `public/forge/sets/tkbc`, teintés selon la rareté), aussi proposés dans l'assistant pas à pas de l'Atelier (mode « Mon image »).
  - Collection et cadres gardés dans ce navigateur (IndexedDB `arcana-forge`). Export PNG 300/600/1200 ppp, planche PDF (jsPDF local, `public/forge/vendor`).
  - « Ouvrir dans l'Atelier » : la carte devient un projet à calques (illustration, cadre, titre, coût de mana, ligne de type, règles avec icônes, ambiance, force/endurance). Conversion : `src/lib/forge/toProject.ts`.
- **Atelier** : l'éditeur à calques complet (inchangé). Ouvrir ou créer un projet y mène directement ; « Retour au menu » ramène à l'Accueil.

Polices de « Créer » : Cinzel, EB Garamond, Alegreya Sans (licence OFL, `public/forge/fonts`), aussi disponibles dans l'Atelier.
La page `/forge` reçoit `frame-ancestors 'self'` et `X-Frame-Options: SAMEORIGIN` (voir `next.config.ts`) ; tout le reste du site garde `DENY`.

## Créateur de carte pas à pas

Accueil « Créer une carte pas à pas », bouton de la barre principale, « Pas à pas » sur un cadre de la bibliothèque ou « Créer pas à pas » sur un cadre communautaire validé. Cinq étapes, avec un aperçu réel (moteur de rendu de l'éditeur) :

1. **Cadre** : modèle original (22 familles × 20 styles), cadre de « Ma bibliothèque », cadre communautaire validé (connexion requise, l'original n'est jamais modifié) ou cadre importé : image PNG/WebP/SVG dont la fenêtre d'illustration transparente est détectée automatiquement (`src/lib/wizard/importFrame.ts`), cadre en calques (archive ZIP ou plusieurs PNG de même taille : un calque par fichier dans l'ordre des noms, recadré sur son contenu ; rôles devinés d'après le nom : nom/titre, type, règles, stats, symbole, illustration… ; les calques « texte_… » sont des textes d'exemple masqués et remplacés par de vrais textes) ou fichier `.arcana-frame.json` ; enregistrement facultatif dans la bibliothèque.
2. **Zones de texte** : coût de mana (`2WU`, `{3}{R}{R}`, hybride `{W/U}` ; pastilles colorées originales), titre, ligne de type, règles, ambiance, force/endurance (ou loyauté), signature. Proposition des textes par l'IA si elle est configurée. Un champ vidé retire son calque.
3. **Illustration** : fichier, image de la bibliothèque ou génération par l'IA ; placée sous le cadre dans la fenêtre d'illustration, avec zoom et décalage.
4. **Symbole d'extension** : symbole original (forme + lettres, couleur selon la rareté), image importée, ou aucun.
5. **Collectionneur** : numéro/total, rareté, code d'extension, langue, année, nom de l'extension, mention, couleur du texte.

**Toutes les options (versions originales, aucun visuel repris)** : cadre classique généré par couleur (blanc, bleu, noir, rouge, vert, hybride à deux couleurs, or, artefact, terrain, incolore), bordure (noire, blanche, argent, or, sans), époque (moderne, ancien, futuriste) ; effets `src/lib/templates/effects.ts` (légendaire, ciel étoilé, miracle, translucide, neige, art étendu, art haut, art pleine carte, sans texte) ; marge d'impression 1/8 po ; 22 familles dont aventure, scindée, retournée, classe, bataille (horizontale, défense), niveaux, prototype, double face modale et transformation (marques de face). Textes : surnom, tampon de date, taille des règles, masquage des rappels. Illustration : rotation, noir et blanc. Symbole : position. Étape **Filigrane** : forme du catalogue, lettres ou image, une ou deux couleurs, opacité, taille, position. Collectionneur : artiste, nouveau style, numéro de série.

**Jeu d'icônes personnel** (étape Textes, « Mon jeu d'icônes ») : l'utilisateur importe ses propres icônes (ZIP ou images), reconnues par leur nom (`W.svg`, `mana_u.png`, `2.png`, `tap.png`, `W-U.png`… ; `src/lib/iconset/codes.ts`), ou indique le symbole d'un fichier non reconnu. Elles sont gardées dans le navigateur (IndexedDB `arcana-iconset`), jamais publiées. Elles remplacent les pastilles du coût de mana et s'affichent en ligne dans les textes à la place de `{W}`, `{T}`… : un calque texte porte `symbols` (code → image), rendu par `SymbolTextNode` (mise en page `src/lib/iconset/layout.ts`) dans l'éditeur, les exports PNG/PDF et SVG. Le texte reste modifiable.

« Créer la carte » ouvre un nouveau projet (l'extension devient la collection du projet) ; « Ajouter au projet ouvert » ajoute la carte à la collection en cours. Le résultat est une carte normale : chaque élément est un calque modifiable. Code : `src/lib/wizard/build.ts` (construction pure, testée), `src/store/wizard.ts`, `src/components/wizard/CardWizardDialog.tsx`. Tests : `src/lib/wizard/build.test.ts`, `e2e/wizard.spec.ts`, `e2e/wizard-ai.spec.ts`, test communautaire dans `e2e/community.spec.ts`.

## Ce qui fonctionne — phase 5 (finalisation)

**Plusieurs cartes par projet et collections** (onglet « Cartes » du panneau gauche, bouton « Collection »)
- Ajouter une carte vierge (même format) ou depuis un modèle (type × style), dupliquer, créer une variante (référence à la carte d'origine), réordonner, supprimer (un projet garde au moins une carte), naviguer au clavier (↑/↓). Tout passe par des opérations : annulation/rétablissement et enregistrement compris.
- Métadonnées de chaque carte (panneau Propriétés → Collection) : numéro, rareté (commune, peu commune, rare, mythique, spéciale), type, couleurs (cases W U B R G, ou détection automatique depuis le coût de mana écrit sur la carte).
- Fenêtre Collection : nom, code et description de l'extension ; grille de miniatures ; recherche, filtres (type, couleur, rareté) et tri (ordre, numéro, nom, type, couleur, rareté, croissant/décroissant) ; statistiques ; renommage dans la grille ; sélection multiple avec modification en série (rareté, type, couleurs, fond), numérotation dans l'ordre affiché (« 001 », « 002 »…), duplication et variantes en série, suppression confirmée, export de la sélection.
- Format de fichier version 4 (`collection`), avec migration automatique des projets et fichiers des versions précédentes.

**Export multiple** (fenêtre Exporter → « Cartes » : carte active, toutes les cartes ou sélection de la collection)
- PNG/WebP/JPEG/SVG de plusieurs cartes : une archive **ZIP** (une image par face, nommée « numéro-nom-face ») avec la liste des cartes en **CSV** (séparateur « ; », formules neutralisées pour les tableurs).
- PDF « une page par face » de toutes les cartes choisies ; **planches A4/Lettre mixtes** (N exemplaires de chaque carte, versos en miroir, traits de coupe). Une planche exige des cartes de même format : sinon l'export est bloqué avec un message clair.

**Sauvegarde en ligne** (bouton nuage de la barre du haut, ou « Ouvrir un projet en ligne » sur l'accueil ; connexion requise)
- Enregistrer le projet ouvert sur le serveur, le rouvrir depuis n'importe quel navigateur, supprimer (confirmation).
- **Révisions** : les 20 dernières (réglable) sont conservées et rouvrables ; rouvrir une ancienne révision puis enregistrer en fait la version courante.
- **Conflits** : si la copie en ligne a changé ailleurs depuis votre dernière synchronisation, l'enregistrement est refusé et vous choisissez « Écraser la version en ligne » ou « Ouvrir la version en ligne ». La copie locale remplacée est d'abord gardée dans les versions locales.
- Le serveur valide entièrement chaque fichier (schéma du projet, images limitées aux formats autorisés), applique des quotas (taille par projet, espace et nombre de projets par compte) sous verrou transactionnel, et chaque compte ne voit que ses projets.

**Sécurité renforcée**
- En-têtes HTTP sur toutes les réponses : Content-Security-Policy (sources limitées à l'application, pas d'intégration dans une autre page), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, HSTS sur option ; en-tête `X-Powered-By` supprimé.
- Profil → « Sécurité du compte » : changement du mot de passe (les autres appareils sont déconnectés), nombre de sessions ouvertes, déconnexion de tous les appareils.
- « Mot de passe oublié ? » (si le SMTP est configuré) : lien à usage unique valable 1 heure, réponse identique que le compte existe ou non, une demande par minute et par compte, toutes les sessions fermées après réinitialisation, jeton retiré de l'adresse dès son ouverture.

**Accessibilité**
- Audit automatique axe-core (WCAG 2.1 A et AA) dans les tests, thèmes clair et sombre : accueil, éditeur, panneau des cartes, fenêtres Collection, Exporter, Raccourcis, Projets en ligne, Sécurité du compte. Contrastes corrigés (texte des boutons violets et rouges en thème sombre, vert en thème clair), noms accessibles, liste des cartes conforme.
- Fenêtres modales : focus piégé (Tab/Maj+Tab), Échap ferme et rend le focus au bouton d'origine, zones défilantes accessibles au clavier. Raccourcis documentés dans l'application (touche ?).

**Déploiement**
- `Dockerfile` (Next.js autonome, utilisateur non root, sonde de santé `/api/health`, migrations au démarrage), `docker-compose.yml` (application + PostgreSQL), `scripts/backup.sh`, guide `DEPLOIEMENT.md`. L'image a été construite et lancée avec un vrai PostgreSQL pendant le développement (migrations appliquées, santé « healthy », scénario de sauvegarde en ligne réussi contre le conteneur).

## Ce qui fonctionne — phase 4 (comptes et communauté)

Bouton « Cadres de la communauté » (barre supérieure ou accueil), bouton Profil (connexion, inscription, profil), cloche des notifications.

**Comptes** : inscription (e-mail, pseudonyme public unique, mot de passe de 10 caractères minimum), connexion par e-mail ou pseudonyme,
déconnexion. Mots de passe hachés avec scrypt, sessions aléatoires de 30 jours dans un cookie `HttpOnly` / `SameSite=Lax`
(jeton stocké haché en base). Les pseudonymes sont uniques sans tenir compte des majuscules, ne peuvent pas contenir « + »
(réservé aux noms de cadres) et un ancien pseudonyme reste réservé à son compte : un nom public de cadre ne peut jamais être ambigu.

**Profils** : pseudonyme, avatar (PNG/JPEG/WebP, 512 Ko maximum, type réel vérifié), présentation, date d'inscription,
cadres proposés, en attente, validés, refusés, votes positifs reçus, utilisations de ses cadres, galerie des cadres publiés,
distinctions (1er cadre validé, 5, 10, 25, 50, 100). Changer de pseudonyme ne modifie pas les noms déjà publiés.

**Proposer un cadre** : bouton « Proposer mon cadre à la communauté » dans l'éditeur de cadres, ou « Proposer » sur un cadre de
la bibliothèque. Connexion exigée ; le serveur enregistre une version figée et éditable (calques et images intégrées, validée par les
mêmes schémas que l'éditeur), la miniature rendue par le moteur de l'éditeur, le pseudonyme, le style, les couleurs dominantes calculées,
et le statut « En attente de votes ». Contrôles : copie identique d'un cadre proposé ou publié refusée ; **contrôle de similarité**
(empreinte structurelle : types, zones, positions et tailles relatives, couleurs, textes, images) refusant une proposition à 90 % ou plus
d'un cadre existant.

**Votes** : 👍 / 👎, un vote actif par compte et par cadre (clé primaire en base), impossible pour son propre cadre, changement et
retrait libres jusqu'à la validation, positifs et négatifs comptés séparément (les négatifs ne sont jamais soustraits). Barre de progression
« 👍 15/20 votes · Progression : 75 % — Encore 5 votes positifs… », actualisée toutes les 15 s sans recharger la page.
Tout est vérifié côté serveur dans une transaction qui verrouille le cadre.

**Seuil et modération** : au 20e vote positif (20 comptes différents), le cadre passe « Seuil atteint — en modération » et les modérateurs
sont notifiés. Si des votes sont retirés avant la décision, il repasse en attente. Le modérateur valide (le serveur revérifie les 20 votes),
refuse (motif obligatoire, notifié) ou, plus tard, retire un cadre publié (droits, fraude, règles). En mode `auto`, la validation est
immédiate au 20e vote s'il n'y a aucun signalement ouvert. Un cadre validé le reste même si un ancien votant change d'avis (votes clos).

**Noms automatiques** : à la validation, une seule transaction verrouille le compte du créateur, lit son compteur de validations,
attribue « Pseudo », « Pseudo+01 », « Pseudo+02 »… (pseudonyme en vigueur au moment de la validation), enregistre le nom et le numéro
(contraintes d'unicité en base sur le nom public et sur le couple créateur/numéro), incrémente le compteur et publie. Les cadres en attente,
refusés, retirés par le créateur ou brouillons ne consomment aucun numéro ; un cadre publié puis retiré garde le sien.

**Bibliothèque communautaire** : trois sections — « Cadres validés » (aperçu, nom définitif, créateur, date, votes obtenus, utilisations,
style, couleurs dominantes, bouton « Utiliser ce cadre » et « Créer une variante »), « Cadres à voter » (miniature, créateur, date,
votes positifs et négatifs, progression, boutons de vote, aperçu détaillé, signalement), « Mes cadres » (brouillons et cadres personnels
de la bibliothèque locale, propositions en attente, validées, refusées, retirées, avec la note de modération), plus « Modération » pour
les modérateurs (cadres à valider ou signalés, signalements à classer). Filtres : plus récents, plus populaires, plus utilisés, style
(les 20 styles), couleur, créateur, recherche texte.

**Utiliser un cadre et créations dérivées** : « Utiliser ce cadre » ajoute une **copie** éditable à la carte ouverte (ou à une nouvelle carte) ;
l'original publié n'est jamais modifiable par personne. « Créer une variante » ouvre une copie dans l'éditeur de cadres, liée au cadre
d'origine : une fois proposée, elle a son propre statut et ses propres 20 votes, sera nommée d'après son auteur et crédite le créateur
d'origine (affiché dans les galeries ; il est notifié si la variante est validée).

**Notifications** : paliers 5, 10, 15, 19 et 20 votes, validation (« Félicitations ! Votre cadre Sakura+02 a été validé par la communauté… »),
refus, retrait de publication, variante validée (pour le créateur d'origine), signalements et cadres à modérer (pour les modérateurs).
Actualisées toutes les 30 s ; « Tout marquer comme lu ».

**Sécurité** : toutes les règles sont appliquées par le serveur (jamais seulement par le navigateur), requêtes validées (zod) et limitées
en taille, en-tête anti-CSRF obligatoire et contrôle d'origine sur toute modification, limitation de débit par adresse IP (connexion,
actions), signature réelle des images vérifiée, données éditables d'un cadre non publié réservées à son créateur et aux modérateurs,
journal des opérations importantes (`audit_log` : inscriptions, propositions, seuils, validations, refus, retraits, changements de rôle).

## Ce qui fonctionne — phase 3 (IA)

Ouvrez le panneau avec le bouton « Assistant IA » (barre supérieure) ou, depuis l'accueil, « Créer avec l'IA »,
« Générer un cadre avec l'IA », « Analyser une carte de référence ».

**Système A — modification structurelle (assistant conversationnel)**
- L'assistant reçoit la structure réelle de la face affichée (identifiants, rôles, positions, couleurs, textes, sélection) et répond par des **opérations structurées** (`update`, `remove`, `add`, `reorder`, `set_background`).
- Chaque proposition est convertie en opérations du moteur, **validée sur une copie** (schémas + moteur d'opérations, tout ou rien), puis présentée : calques modifiés, ajoutés, supprimés. Rien ne change tant que vous n'avez pas cliqué « Appliquer ».
- Appliquer = une seule étape d'historique : bouton « Annuler », Ctrl+Z ou panneau Historique. « Refuser » ne touche à rien.
- La consigne impose de ne modifier que les éléments explicitement concernés ; le résumé affiché permet de le vérifier, et la comparaison du document montre que les autres calques gardent exactement les mêmes valeurs.
- Une proposition invalide (propriété inconnue, couleur mal formée, calque introuvable…) est rejetée avec un message clair.
- Si la carte change pendant que l'IA réfléchit, la proposition est recalculée sur l'état actuel ; si elle n'est plus applicable, elle est refusée.
- Les demandes qui touchent au contenu d'une image (« enlève le fond », « transforme en croquis ») ne sont jamais simulées par des formes : l'assistant propose une retouche du système B, lancée seulement si vous cliquez.

**Création complète d'une carte (8.1)** : l'IA choisit un type et un style parmi les modèles, écrit des textes originaux, choisit des couleurs par zone, ajoute des ornements vectoriels et rédige le prompt de l'illustration. Vous voyez un aperçu avant d'ouvrir la carte ; l'illustration est générée si un générateur d'images est configuré. Textes, formes et illustration restent des calques indépendants.

**Système B — images**
- Génération d'illustrations, créatures, paysages, objets, symboles, ornements, textures, fonds : prompt, sujet, style (les 20 styles), cadrage, couleurs, format (portrait, carré, paysage), 1 à 4 variantes, image de référence, fond transparent lorsque le modèle le permet. Insertion dans la zone d'illustration (recadrage automatique) ou au centre.
- Retouche : **pinceau de sélection**, rectangle et gomme pour peindre la zone à modifier (envoyée comme masque), consigne libre ou rapide (supprimer, remplacer, changer une couleur, modifier l'arrière-plan, changer le style), suppression du fond, amélioration de la netteté. Aperçu avant/après, puis « Appliquer » ou « Refuser ».
- **Versions** : l'image précédente est conservée dans le calque (format de fichier 3) ; elle peut être restaurée à tout moment (panneau Propriétés ou dialogue de retouche) et reste dans le fichier de projet.

**Génération de cadres (8.5)** : 1 à 3 propositions de cadres **vectoriels** (formes, tracés, groupes, rôles de zone), avec de vraies ouvertures transparentes (groupe isolé + découpe). Chaque proposition est validée par le moteur et affichée en miniature ; celle que vous choisissez s'ouvre dans l'éditeur de cadres, entièrement modifiable.

**Analyse de références (8.6)** : importez une image de carte ; le modèle de vision relève la structure (zones, positions et proportions relatives, couleurs, espacements) et la recrée en calques originaux (rectangles, ellipses, textes génériques) dans une nouvelle carte, un nouveau cadre ou la carte actuelle. Les textes, logos et illustrations de la référence ne sont pas recopiés.

**Contenu textuel (8.7)** : noms, ligne de type, capacités, texte d'ambiance, statistiques, loyauté, suggestions d'équilibrage et thèmes de collection. Les champs sont modifiables et vous cochez ceux à appliquer aux calques texte correspondants (par rôle).

**Comparaison avant/après** : après chaque modification ou retouche IA appliquée, vue côte à côte et superposition avec curseur.

**Architecture et sécurité**
- Adaptateurs séparés côté serveur (`src/server/ai`) : modèle conversationnel et interprétation des modifications (Claude via le SDK officiel `@anthropic-ai/sdk`, sorties structurées ; ou modèle compatible OpenAI), génération et retouche d'images (API Images compatible OpenAI), analyse d'images (modèle avec vision).
- Clés en variables d'environnement, lues uniquement par le serveur ; la route `/api/ai/status` n'expose que la disponibilité, le fournisseur et le modèle.
- Toutes les entrées sont validées (zod), taille et signature réelle des images vérifiées, réponses des modèles validées avant toute utilisation, code d'accès facultatif, limitation de débit, journal serveur des appels (tâche, statut, durée, sans contenu).
- Aucune fausse génération : sans fournisseur, les routes répondent 503 avec la variable à configurer ; en cas d'erreur du fournisseur, le message réel est affiché.

## Ce qui fonctionne — phase 2

**Éditeur de cadres**
- Projet de type « Cadre » (écran d'accueil ou Nouveau projet) : badge « Éditeur de cadres » et bouton « Enregistrer le cadre ».
- Zones prêtes à placer (menu Zones de la barre d'outils) : contour extérieur, contour intérieur, zones d'illustration, de titre, de type, de capacités, de statistiques, ornement et **ouverture transparente** (perce réellement le cadre).
- Chaque calque peut recevoir un **rôle** (titre, coût, illustration, capacités, etc.) utilisé par les modèles et, plus tard, par l'IA.
- Un cadre enregistré est lié à sa ressource : le réenregistrer met à jour la ressource et conserve la version précédente (10 versions restaurables).
- « Modifier » rouvre un cadre de la bibliothèque dans l'éditeur ; « Variante » crée une nouvelle ressource qui garde la référence à l'original.
- Appliquer un cadre à une carte en insère une **copie éditable** (groupe isolé mis à l'échelle de la carte) : la ressource d'origine n'est jamais modifiée.

**Masques et transparence**
- Groupes **isolés** : une découpe ou un masque à l'intérieur n'affecte que le groupe, pas le reste de la carte.
- « Créer un masque » : la forme du dessus de la sélection devient le masque des calques sélectionnés (mode « Masque » = la forme garde seulement ce qu'elle recouvre). Le masque reste un calque normal, déplaçable et modifiable.
- Le mode « Découpe » (phase 1) perce une zone transparente ; dans un groupe isolé, il ne perce que ce groupe.

**Modèles et styles**
- 14 types de carte (créature, terrain, artefact, enchantement, éphémère, rituel, planeswalker, saga, équipement, véhicule, jeton, emblème, recto verso, entièrement personnalisée) × 20 styles originaux (fantasy, manga, anime, pastel, sketch, rough sketch, storyboard, line art, aquarelle, encre de Chine, gothique, art nouveau, Asie antique, Japon traditionnel, Chine ancienne, minimaliste, futuriste, steampunk, full art, sans bordure).
- Aperçu avant application ; nouveau projet ou remplacement de la carte courante (annulable). Tout est construit en calques vectoriels, sans image sous droits.

**Bibliothèque personnelle** (navigateur, IndexedDB)
- Cadres, modèles (carte complète), éléments (sélection réutilisable), images et palettes.
- Recherche (sans tenir compte des accents) par nom, étiquette ou dossier, dossiers, favoris, renommage, étiquettes, duplication, suppression avec confirmation, historique des versions.
- Export/import d'une ressource en fichier `.arcana-<type>.json` (par exemple `.arcana-frame.json`) (validé et migré à l'import).
- Les palettes enregistrées apparaissent dans le sélecteur de couleurs.

**Recto/verso**
- Onglets Recto/Verso au-dessus de la carte ; verso vierge, copie du recto ou dos de carte prêt à l'emploi ; suppression du verso. Chaque face a ses propres calques, fond et historique d'édition commun.

**Export avancé**
- PNG, WebP, JPEG, **SVG** (vectoriel : formes, textes, dégradés, découpes et masques) et **PDF**.
- Recto, verso ou les deux ; 72 à 600 DPI ; fond transparent ; **fond perdu** inclus ou non.
- PDF « une carte par page » au format exact en mm, ou **planche A4/Letter** avec nombre de copies, espacement et **traits de coupe** ; le verso est placé en miroir pour l'impression recto verso.
- Aperçu des faces avant export.

## Ce qui fonctionne (phase 1)

**Projets et cartes**
- Écran d'accueil : carte vierge, cadre de base (9 calques éditables, aucun élément sous droits), import, reprise du dernier projet, projets récents.
- Formats prédéfinis (standard 63 × 88 mm, mini, tarot, carré) ou dimensions personnalisées ; arrondi des coins ; fond uni, dégradé ou transparent ; fond perdu et marge de sécurité affichés.
- Nom du projet modifiable, état de sauvegarde affiché en permanence.

**Espace de travail**
- Zoom de 10 % à 800 % (Ctrl + molette autour du curseur, boutons, préréglages, ajuster à l'écran), déplacement de la vue (outil Main, barre d'espace, bouton du milieu, molette).
- Règles en millimètres, repères tirés depuis les règles (déplaçables, suppression par double-clic ou en les ramenant sur la règle), grille activable, magnétisme aux repères, à la grille, aux bords/centres de la carte et des autres calques (guides intelligents ; Alt pour désactiver).
- Damier de transparence : ce qui est transparent à l'écran l'est réellement à l'export.
- Mode plein écran, thème clair/sombre, panneaux gauche/droit masquables.

**Calques**
- Types : rectangle, ellipse, polygone, étoile, ligne, tracé libre vectoriel, texte, image, groupe (imbrications illimitées).
- Chaque calque : déplacer, redimensionner, étirer, pivoter sur 360° (magnétisme tous les 45°), miroir horizontal/vertical, dupliquer, supprimer, masquer, verrouiller, renommer, réordonner (boutons, raccourcis, glisser-déposer dans la liste, y compris dans un groupe), grouper/dissocier (les transformations du groupe sont reportées sur les enfants).
- Sélection multiple (Maj + clic, lasso), Ctrl + clic ou double-clic pour atteindre un élément dans un groupe.
- Alignement (sur la carte ou entre calques) et répartition ; copier/couper/coller ; copier/coller le style.

**Propriétés (valeurs numériques précises, en mm ou en px)**
- Position, taille, rotation, échelle (groupes), opacité, 17 modes de fusion dont **« Découpe »** qui perce une zone réellement transparente.
- Remplissage : aucun, uni, dégradé linéaire (angle) ou radial, jusqu'à 16 couleurs.
- Contour (couleur, épaisseur, plein/tirets/pointillés), arrondi des coins, ombre (couleur, flou, décalage, opacité).
- Sélecteur de couleurs : zone TSV, teinte, alpha, HEX, RVB, TSL, pipette, favoris, couleurs récentes, palettes (identités de couleur, pastel, néon, métallique, ancien, monochrome).
- Texte : édition directe sur la carte (double-clic), police (polices du système ou nom libre), taille, gras, italique, souligné, alignement (dont justifié), alignement vertical, interligne, espacement des caractères, marge intérieure, contour, ombre, dégradé, hauteur ajustée au contenu (désactivable).
- Image : import PNG, JPEG, WebP, SVG (bouton, glisser-déposer sur la carte, ou menu Importer ; 25 Mo max, format vérifié), recadrage non destructif, ajustement aux proportions, remplacement en gardant les réglages.

**Historique et sauvegarde**
- Annuler/rétablir illimité dans la session (200 étapes), panneau Historique cliquable. Les gestes continus (curseurs, couleurs) comptent pour une seule étape.
- Sauvegarde automatique 1,5 s après chaque modification (désactivable), sauvegarde manuelle (Ctrl+S) qui crée aussi une **version** restaurable (30 conservées), « Enregistrer sous » (copie indépendante), avertissement avant fermeture si des modifications ne sont pas enregistrées, reprise du dernier projet au lancement.
- Fichier de projet natif **`.arcana.json`** : versionné, avec mécanisme de migrations, images embarquées, validé à l'import (schémas zod). Il conserve calques, groupes, styles, transformations, textes, métadonnées et paramètres.

**Export**
- PNG, WebP (transparence) et JPEG ; 72, 150, 300 ou 600 DPI ; dimensions exactes calculées depuis les millimètres ; fond transparent optionnel ; coins arrondis transparents. Guides, grille, marges et sélection ne sont jamais exportés.

## Limites connues (à lire)

- **Stockage** : les projets vivent dans le navigateur (IndexedDB) tant qu'ils ne sont pas enregistrés en ligne. Effacer les données du site supprime les projets non enregistrés en ligne. La sauvegarde en ligne n'est pas automatique : elle se fait avec le bouton « Enregistrer en ligne ».
- **Sauvegarde en ligne — limites** : pas de synchronisation automatique ni d'édition simultanée à plusieurs ; le conflit se résout en choisissant une version entière (pas de fusion carte par carte). Taille limitée à 20 Mo par projet par défaut (images comprises). Les images sont stockées dans PostgreSQL.
- **Collections — limites** : une planche d'impression ne mélange que des cartes de même format ; la détection automatique des couleurs lit les symboles du coût de mana écrits en texte ({R}, W…) ; jusqu'à 500 cartes par projet (les miniatures se calculent progressivement sur les gros projets).
- **PDF matriciel** : les cartes sont placées dans le PDF comme images à la résolution choisie (300 DPI conseillé pour l'impression), pas en vectoriel. Le SVG, lui, est vectoriel.
- **SVG approché** sur certains points : ombres (filtre SVG) et modes de fusion (`mix-blend-mode`) sont traduits mais peuvent différer légèrement selon le logiciel qui ouvre le fichier ; les polices ne sont pas embarquées (le texte reste du texte, rendu avec les polices de l'ordinateur qui ouvre le fichier). Une découpe hors groupe isolé est traduite comme découpe de toute la face.
- Pendant le déplacement d'un calque à l'intérieur d'un groupe isolé, l'aperçu du groupe se met à jour à la fin du geste (léger décalage visuel pendant le glisser).
- **IA — limites** : la qualité des propositions dépend entièrement du modèle utilisé et n'a pas pu être évaluée faute de clé réelle pendant le développement (voir les tests). L'assistant voit la face affichée seulement (pas l'autre face ni les autres projets). La comparaison avant/après porte sur la dernière modification IA appliquée. La retouche travaille sur une copie de l'image limitée à 1536 px de côté. Les images générées sont matricielles et ne sont pas vectorisées. Les cadres générés n'utilisent que des formes vectorielles (pas de texture générée intégrée). La limitation de débit est en mémoire (réinitialisée au redémarrage, par instance de serveur).
- **Communauté — limites** :
  - pas de vérification de l'adresse e-mail à l'inscription ; la réinitialisation du mot de passe n'existe que si vous configurez un serveur SMTP (sinon un compte oublié se récupère par un administrateur en base) ;
  - la protection contre les faux comptes se limite à l'unicité des comptes, à la limitation de débit par IP, à l'âge minimal facultatif des votants et au signalement « fraude aux votes » : rien n'empêche une personne déterminée de créer plusieurs comptes ; la modération manuelle (par défaut) sert de dernier contrôle ;
  - le contrôle de similarité est structurel (empreinte des calques), pas visuel : deux cadres très différents dans leur structure mais visuellement proches ne sont pas détectés ; il compare la proposition à tous les cadres en attente ou publiés en mémoire, ce qui convient jusqu'à quelques milliers de cadres ;
  - la miniature est produite par le navigateur (rendu réel de l'éditeur) ; le serveur vérifie que c'est une image valide mais ne peut pas garantir qu'elle correspond exactement aux données envoyées ;
  - images et avatars sont stockés dans PostgreSQL (pas encore de stockage objet S3) ; la limitation de débit est en mémoire (par instance de serveur) ;
  - « cadres créés » sur le profil compte les cadres proposés : les brouillons restent privés sur l'appareil et ne sont pas connus du serveur ;
  - actualisation des votes et notifications par interrogation périodique (15 et 30 s), pas en temps réel instantané ; pas de commentaires (non demandés pour cette phase).
- **Non implémenté** : prévisualisation automatique d'un cadre sur plusieurs cartes d'exemple, partage public des autres ressources (modèles, images, palettes : seuls les cadres sont partageables).
- **Mise en forme partielle d'un texte** (un mot en gras dans une phrase) : non implémentée ; chaque calque texte a un style unique.
- **Déformation libre** (inclinaison, perspective) : non disponible ; seuls étirement, rotation et miroir le sont.
- Les groupes pivotent autour de leur origine et non de leur centre ; les modes de fusion s'appliquent aux éléments, pas aux groupes.
- Le mode « Découpe » perce tout ce qui est en dessous sur la carte (y compris le fond), ce qui est voulu pour créer des ouvertures.
- Polices : seules les polices installées sur l'ordinateur sont disponibles (pas de chargement de polices web).
- Les panneaux peuvent être masqués mais pas encore réorganisés.
- Pas d'outils de dessin matriciel sur la carte (les masques sont vectoriels ; le pinceau de sélection existe dans la retouche IA).
- Le glisser-déposer dans la liste des calques et l'utilisation tactile sur tablette fonctionnent mais ne sont pas couverts par les tests automatisés.
- Les SVG importés sont traités comme des images (affichés, non éditables en calques vectoriels).

## Étapes restantes

Les cinq phases du cahier des charges sont livrées. Ce qui reste à faire de votre côté ou dans une suite éventuelle :
- **À faire par vous** : essayer l'IA avec vos propres clés (jamais testée contre un vrai fournisseur pendant le développement), choisir un hébergement et déployer (`DEPLOIEMENT.md`), configurer un SMTP si vous voulez la réinitialisation par e-mail.
- **Non réalisé** : vérification de l'adresse e-mail à l'inscription, suppression de compte en libre-service, stockage objet (S3) pour les images, limitation de débit partagée entre plusieurs instances (Redis), synchronisation automatique et collaboration en temps réel, mise en forme partielle d'un texte, déformation libre, chargement de polices web, test sur tablette tactile, audit d'accessibilité manuel avec lecteur d'écran (seul l'audit automatique axe-core et la navigation clavier sont testés).

## Architecture

```
src/
  app/                     Next.js (App Router) : page unique, styles globaux, thèmes
  lib/                     Logique pure, sans React, testée unitairement
    document/              Modèle versionné (types.ts), schémas zod, fabriques, arbre de calques, sérialisation + migrations
    operations/            Opérations structurées validées et atomiques (seule façon de modifier un projet)
    history/               Historique à instantanés immuables (partage structurel immer), fusion des gestes continus
    storage/               IndexedDB : projets, versions, images
    export/                Rendu hors écran (PNG/JPEG/WebP), SVG vectoriel, PDF (cartes et planches)
    templates/             Types de carte, styles originaux, construction des modèles en calques
    library/               Bibliothèque personnelle : types, fichiers de ressource, stockage IndexedDB et versions
    ai/                    Protocole IA partagé (schémas), contexte de carte, conversion en opérations, construction de calques
    community/             Règles de la communauté (seuil, noms, similarité, couleurs), types et schémas des requêtes, client HTTP
  server/ai/               Serveur uniquement : configuration, adaptateurs fournisseurs, consignes, garde-fous
  server/community/        Serveur uniquement : PostgreSQL (pool, transactions), comptes et sessions, sécurité du compte, cadres et votes, modération, notifications, profils
  server/cloud/            Serveur uniquement : projets en ligne (quotas, révisions, conflits)
  lib/collection/          Collections : tri, filtres, couleurs, numérotation, variantes, statistiques, CSV
  app/api/ai/              Routes : status, assist, create, frame, analyze, text, image/generate, image/edit
  app/api/                 Routes : cloud/projects (+ [id], [id]/revisions), auth/password, auth/logout-all, auth/sessions, auth/password-reset/*, health ; communauté : auth/*, profile, users/[pseudo], avatars/[id], frames (+ [id]/vote, use, report, withdraw, moderate, data, preview), moderation/reports, notifications, community/status
    color/ geometry/ assets/
  store/                   Zustand : état de l'éditeur, réglages persistés, commandes, persistance
  components/
    canvas/                Rendu Konva : nœuds de calques, interactions, transformateur, magnétisme, aides
    workspace/             Règles, zone de travail, édition de texte, zoom
    panels/ dialogs/ color/ ui/
e2e/                       Tests Playwright (+ e2e/mock-ai : faux fournisseur IA réservé aux tests)
db/                        Migrations SQL (db/migrations) et outil de migration (db/migrate.mjs)
scripts/                   pg-temp.mjs (PostgreSQL jetable pour les tests), set-role.mjs (rôles modérateur/admin)
test/                      Mise en place de PostgreSQL pour Vitest
```

Modèle de données (PostgreSQL, `db/migrations/001_communaute.sql`, `002_projets_en_ligne.sql` : `cloud_projects`, `cloud_project_revisions` ; `003_securite.sql` : `password_resets`) : `users` (avec `validated_frame_count`), `usernames` (pseudonymes
actuels et anciens), `sessions`, `frames` (données éditables figées, miniature, statut, `public_name`, `validation_sequence`,
`original_frame_id`), `frame_votes` (clé primaire cadre + votant), `frame_vote_milestones`, `frame_uses`, `notifications`,
`moderation_reports`, `audit_log`.

Principes :
- **Toute modification passe par une opération** (`src/lib/operations`) : `add_layer`, `set_property`, `update_layer`,
  `move_layer`, `group_layers`, `ungroup`, `update_card`… Chaque lot est validé (schémas zod) puis appliqué
  en entier ou pas du tout, et enregistré dans l'historique. Les calques non concernés gardent exactement la même
  référence mémoire : une modification ne régénère jamais la carte. C'est le « système A » prévu pour l'IA.
- **Unités** : les calques sont stockés en pixels à 300 DPI ; l'export à 300 DPI est donc 1:1.
- **Format de fichier** (version 4 : rôles, groupes isolés, type de projet carte/cadre, versions des images, collection) : `formatVersion` + table `MIGRATIONS` dans `src/lib/document/serialize.ts` pour faire évoluer le format.
- Konva est chargé uniquement côté navigateur (`next/dynamic`, `ssr: false`).

## Raccourcis principaux

V sélection · H main · T texte · R rectangle · E ellipse · Y polygone · S étoile · L ligne · P tracé libre · I image ·
Ctrl+Z / Ctrl+Maj+Z annuler/rétablir · Ctrl+S enregistrer · Ctrl+D dupliquer · Ctrl+G / Ctrl+Maj+G grouper/dissocier ·
Ctrl+C / Ctrl+V copier/coller · Ctrl+Alt+C / Ctrl+Alt+V style · Suppr supprimer · flèches (Maj ×10) déplacer ·
Ctrl+0 ajuster · ? liste complète dans l'application.

## Droits

Le cadre de base, les 20 styles, les modèles et les palettes fournis sont originaux. N'importez que des illustrations, symboles et logos dont vous détenez les droits.
