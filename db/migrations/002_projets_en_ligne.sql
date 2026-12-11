-- Phase 5 : sauvegarde des projets en ligne, avec historique des révisions.
CREATE TABLE cloud_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Identifiant du projet côté navigateur (project.id) : un même projet garde la même copie en ligne
  local_id text NOT NULL CHECK (char_length(local_id) BETWEEN 1 AND 100),
  title text NOT NULL CHECK (char_length(title) <= 200),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  card_count integer NOT NULL CHECK (card_count >= 1),
  size_bytes integer NOT NULL CHECK (size_bytes >= 0),
  -- Fichier .arcana.json complet (images comprises), validé et normalisé par le serveur
  data text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, local_id)
);
CREATE INDEX cloud_projects_owner_idx ON cloud_projects (owner_id, updated_at DESC);

CREATE TABLE cloud_project_revisions (
  project_id uuid NOT NULL REFERENCES cloud_projects(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  title text NOT NULL,
  card_count integer NOT NULL,
  size_bytes integer NOT NULL,
  data text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, revision)
);
