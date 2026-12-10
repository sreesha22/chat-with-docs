CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per uploaded file. Uploading the same filename again REPLACES it
-- (old row + its chunks are hard-deleted in one transaction; version goes up).
CREATE TABLE documents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename     TEXT NOT NULL,
  version      INT  NOT NULL DEFAULT 1,
  status       TEXT NOT NULL DEFAULT 'processing'
               CHECK (status IN ('processing','ready','failed')),
  error        TEXT,
  page_count   INT,
  content_hash TEXT,
  storage_path TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, filename)
);

-- Pieces of text (or whole tables) with their embeddings.
-- user_id is copied here on purpose: every search filters on it directly.
CREATE TABLE chunks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chunk_index INT  NOT NULL,
  page_start  INT  NOT NULL,
  page_end    INT  NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text','table')),
  content     TEXT NOT NULL,
  embedding   vector(768) NOT NULL
);

CREATE INDEX chunks_user_idx ON chunks (user_id);
CREATE INDEX chunks_doc_idx  ON chunks (document_id);
CREATE INDEX chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
