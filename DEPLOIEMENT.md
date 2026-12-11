# Déployer Arcana Studio

Ce guide décrit une mise en production sur un serveur à vous (VPS, machine dédiée) avec Docker, puis les variantes.
Aucun identifiant n'est fourni : toutes les valeurs sont à choisir ou à obtenir auprès de vos fournisseurs.

## 1. Ce dont l'application a besoin

| Élément | Obligatoire ? | Rôle |
|---|---|---|
| Node.js 20+ ou Docker | oui | exécuter l'application (Next.js) |
| PostgreSQL 13+ | non | comptes, communauté, **sauvegarde en ligne**. Sans base, l'éditeur fonctionne seul (stockage dans le navigateur). |
| Clés IA (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) | non | fonctions IA (voir README) |
| Serveur SMTP (`SMTP_URL`, `MAIL_FROM`, `APP_URL`) | non | réinitialisation du mot de passe par e-mail |
| Nom de domaine + HTTPS | fortement conseillé | cookies de session sécurisés, HSTS |

## 2. Docker Compose (application + PostgreSQL)

Sur le serveur (Docker et le plugin `compose` installés) :

```bash
git clone <votre dépôt> arcana-studio && cd arcana-studio     # ou copiez le dossier livré
cp .env.example .env
```

Éditez `.env` :

```ini
POSTGRES_PASSWORD=<mot de passe long et aléatoire, par ex. : openssl rand -hex 24>
APP_URL=https://arcana.votre-domaine.fr
COOKIE_SECURE=true
# Facultatif : IA, SMTP, limites… (voir .env.example)
```

`DATABASE_URL` est construit automatiquement par `docker-compose.yml` pour le conteneur de l'application ;
ne le renseignez pas dans `.env` pour Docker.

```bash
docker compose up -d --build
docker compose logs -f app        # « Migrations appliquées … » puis « Ready »
curl http://127.0.0.1:3000/api/health   # {"status":"ok","db":"ok"}
```

Au démarrage, le conteneur applique les migrations SQL manquantes (`MIGRATE_ON_START=false` pour le désactiver),
puis lance le serveur sous un utilisateur non root. L'image contient une sonde de santé (`/api/health`).

Créez ensuite votre compte dans l'application, puis donnez-vous le rôle de modérateur :

```bash
docker compose exec app node scripts/set-role.mjs VotrePseudo admin      # ou moderator
```

(sans Docker : `DATABASE_URL=… npm run db:role -- VotrePseudo admin`).

## 3. HTTPS (proxy inverse)

L'application écoute en HTTP sur le port 3000. Placez devant elle un proxy inverse qui gère le certificat, par exemple **Caddy** :

```
arcana.votre-domaine.fr {
  reverse_proxy 127.0.0.1:3000
  request_body {
    max_size 30MB
  }
}
```

ou **nginx** (avec un certificat Let's Encrypt via certbot) :

```nginx
server {
  server_name arcana.votre-domaine.fr;
  client_max_body_size 30m;               # projets en ligne jusqu'à 20 Mo + marge
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;   # utilisé pour la limitation de débit
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  listen 443 ssl; # certificats gérés par certbot
}
```

Important :
- Le proxy doit **remplacer** `X-Forwarded-For` par l'adresse réelle du client (comme ci-dessus) : la limitation de débit s'appuie dessus.
- Une fois le HTTPS en place, ajoutez `ENABLE_HSTS=true` dans `.env` et relancez (`docker compose up -d`).
- Ne publiez pas le port 5432 sur Internet : `docker-compose.yml` le limite à `127.0.0.1`.

## 4. Sans Docker (Node.js directement)

```bash
npm ci
npm run build
DATABASE_URL=postgres://… npm run db:migrate
# variables dans .env.local ou l'environnement du service (systemd, PM2…)
npm start            # port 3000 (PORT=… pour le changer)
```

Exemple d'unité systemd : `ExecStart=/usr/bin/npm start`, `WorkingDirectory=/opt/arcana-studio`,
`EnvironmentFile=/opt/arcana-studio/.env.production`, `User=arcana`, `Restart=on-failure`.

Hébergeurs « plateforme » (Railway, Render, Fly.io, Scalingo, Clever Cloud…) : construisez avec le `Dockerfile` fourni,
attachez un PostgreSQL de la plateforme et renseignez `DATABASE_URL` et les autres variables dans leur interface.
Les plateformes « serverless » (fonctions éphémères) conviennent mal : la limitation de débit est en mémoire et les
générations IA peuvent durer plus d'une minute.

## 5. Sauvegardes et restauration

Toutes les données serveur (comptes, cadres, votes, projets en ligne et leurs révisions, images) sont dans PostgreSQL.

```bash
sh scripts/backup.sh                          # écrit backups/arcana-AAAAMMJJ-HHMMSS.sql.gz
# restauration dans une base vide :
gunzip -c backups/arcana-….sql.gz | docker compose exec -T postgres psql -U arcana -d arcana
```

Planifiez la sauvegarde (cron quotidien, par exemple `0 3 * * * cd /opt/arcana-studio && sh scripts/backup.sh`)
et copiez le dossier `backups/` hors du serveur. Testez une restauration au moins une fois.

Les projets non enregistrés en ligne vivent uniquement dans le navigateur de chaque utilisateur
(IndexedDB) : ils ne sont pas couverts par ces sauvegardes.

## 6. Mises à jour

```bash
git pull            # ou remplacez les fichiers
docker compose up -d --build     # les nouvelles migrations s'appliquent au démarrage
```

Faites une sauvegarde avant chaque mise à jour.

## 7. Vérifications après déploiement

- `https://…/api/health` répond `{"status":"ok","db":"ok"}`.
- Les en-têtes de sécurité sont présents : `curl -sI https://… | grep -i content-security-policy`.
- Création d'un compte, enregistrement d'un projet en ligne, ouverture depuis un autre navigateur.
- Si le SMTP est configuré : « Mot de passe oublié ? » envoie bien l'e-mail (vérifiez le dossier indésirables ;
  configurez SPF/DKIM pour votre domaine d'envoi chez votre fournisseur).

## 8. Limites d'exploitation à connaître

- Limitation de débit **en mémoire** : par instance, remise à zéro au redémarrage. Avec plusieurs instances derrière
  un répartiteur, chaque instance applique ses propres limites.
- Images (cadres, avatars, projets en ligne) stockées **dans PostgreSQL** : prévoyez l'espace disque
  (quota par défaut : 200 Mo par compte × nombre de comptes actifs) ; pas de stockage objet (S3) pour l'instant.
- Pas d'envoi d'e-mail de vérification d'adresse à l'inscription.
