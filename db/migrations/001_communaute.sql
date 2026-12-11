-- Arcana Studio — phase 4 : comptes, cadres communautaires, votes, modération, notifications.
-- PostgreSQL 13 ou plus récent (gen_random_uuid intégré).

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  username text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
  bio text NOT NULL DEFAULT '',
  avatar bytea,
  avatar_mime text,
  -- Nombre de cadres validés : sert à la numérotation Pseudo, Pseudo+01, Pseudo+02…
  validated_frame_count integer NOT NULL DEFAULT 0 CHECK (validated_frame_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));
CREATE UNIQUE INDEX users_username_key ON users (lower(username));

-- Tous les pseudonymes utilisés (actuels et anciens) : un pseudonyme ne peut jamais être repris
-- par un autre compte, ce qui garantit l'unicité des noms publics des cadres.
CREATE TABLE usernames (
  name_key text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE frames (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES users (id),
  creator_name_at_submission text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  style text NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  dominant_colors text[] NOT NULL DEFAULT '{}',
  color_families text[] NOT NULL DEFAULT '{}',
  -- Version figée et éditable de la proposition (calques, images intégrées)
  editable_data jsonb NOT NULL,
  content_hash text NOT NULL,
  fingerprint text[] NOT NULL,
  preview bytea NOT NULL,
  preview_mime text NOT NULL DEFAULT 'image/png',
  status text NOT NULL CHECK (status IN ('pending', 'in_review', 'validated', 'rejected', 'removed', 'withdrawn')),
  positive_count integer NOT NULL DEFAULT 0,
  negative_count integer NOT NULL DEFAULT 0,
  positive_at_validation integer,
  use_count integer NOT NULL DEFAULT 0,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  eligible_at timestamptz,
  validated_at timestamptz,
  closed_at timestamptz,
  moderation_note text,
  public_name text,
  validation_sequence integer,
  original_frame_id uuid REFERENCES frames (id),
  original_creator_id uuid REFERENCES users (id),
  CONSTRAINT frames_public_name_key UNIQUE (public_name),
  CONSTRAINT frames_creator_sequence_key UNIQUE (creator_id, validation_sequence),
  CONSTRAINT frames_validated_has_name CHECK (status <> 'validated' OR (public_name IS NOT NULL AND validation_sequence IS NOT NULL))
);
CREATE INDEX frames_status_idx ON frames (status, submitted_at DESC);
CREATE INDEX frames_creator_idx ON frames (creator_id);
CREATE INDEX frames_hash_idx ON frames (content_hash);

-- Un vote actif maximum par compte et par cadre (clé primaire).
CREATE TABLE frame_votes (
  frame_id uuid NOT NULL REFERENCES frames (id) ON DELETE CASCADE,
  voter_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  value smallint NOT NULL CHECK (value IN (-1, 1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (frame_id, voter_id)
);

-- Paliers déjà notifiés (5, 10, 15, 19, 20) : pas de notification en double si un vote oscille.
CREATE TABLE frame_vote_milestones (
  frame_id uuid NOT NULL REFERENCES frames (id) ON DELETE CASCADE,
  threshold integer NOT NULL,
  reached_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (frame_id, threshold)
);

-- Utilisations d'un cadre publié (une par compte).
CREATE TABLE frame_uses (
  frame_id uuid NOT NULL REFERENCES frames (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  used_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (frame_id, user_id)
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type text NOT NULL,
  message text NOT NULL,
  frame_id uuid REFERENCES frames (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE moderation_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  frame_id uuid NOT NULL REFERENCES frames (id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('droits', 'contenu', 'fraude', 'copie', 'autre')),
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users (id)
);
-- Un seul signalement ouvert par compte et par cadre.
CREATE UNIQUE INDEX moderation_reports_open_key ON moderation_reports (frame_id, reporter_id) WHERE status = 'open';

-- Journal des opérations importantes (votes exclus : ils sont dans frame_votes).
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid REFERENCES users (id) ON DELETE SET NULL,
  action text NOT NULL,
  frame_id uuid REFERENCES frames (id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'
);
