/*
# Chat storage for the NORA AI assistant (single-tenant, no sign-in)

1. New Tables
- `chat_sessions`: one row per conversation.
  - `id` (uuid, primary key)
  - `title` (text, defaults to 'Yeni sohbet')
  - `client` (jsonb, snapshot of the device info detected in the browser)
  - `created_at`, `updated_at` (timestamps)
- `chat_messages`: one row per chat message.
  - `id` (uuid, primary key)
  - `session_id` (uuid, foreign key to chat_sessions, cascading delete)
  - `role` (text: 'user' or 'assistant')
  - `content` (text, the message body, may contain markdown)
  - `meta` (jsonb, e.g. which engine produced the answer)
  - `created_at` (timestamp)

2. Indexes
- `idx_chat_messages_session` on (session_id, created_at) for fast message loading.

3. Security
- RLS enabled on both tables.
- This app intentionally has no sign-in screen: it is a single-tenant,
  shared chat history. All policies target `anon` + `authenticated` and
  allow full access (`USING (true)`) by design.
- Full CRUD granted to `anon` + `authenticated` so the Data API works.
*/

CREATE TABLE IF NOT EXISTS chat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT 'Yeni sohbet',
  client jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages (session_id, created_at);

ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON chat_sessions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON chat_messages TO anon, authenticated;

DROP POLICY IF EXISTS "sessions_select" ON chat_sessions;
CREATE POLICY "sessions_select" ON chat_sessions
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "sessions_insert" ON chat_sessions;
CREATE POLICY "sessions_insert" ON chat_sessions
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "sessions_update" ON chat_sessions;
CREATE POLICY "sessions_update" ON chat_sessions
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "sessions_delete" ON chat_sessions;
CREATE POLICY "sessions_delete" ON chat_sessions
FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "messages_select" ON chat_messages;
CREATE POLICY "messages_select" ON chat_messages
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "messages_insert" ON chat_messages;
CREATE POLICY "messages_insert" ON chat_messages
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "messages_update" ON chat_messages;
CREATE POLICY "messages_update" ON chat_messages
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "messages_delete" ON chat_messages;
CREATE POLICY "messages_delete" ON chat_messages
FOR DELETE TO anon, authenticated USING (true);
