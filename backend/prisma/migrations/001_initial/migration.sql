-- GoFind | PostgreSQL 17 | Reference DDL for a fresh database
BEGIN;
CREATE SCHEMA business;
CREATE SCHEMA ai;
-- Tables here are created by the LangGraph checkpointer with its own migration.
CREATE SCHEMA checkpoint;

CREATE TABLE business.users (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('guest','renter','owner'))
);

CREATE TABLE business.search_briefs (
  user_id text PRIMARY KEY REFERENCES business.users,
  criteria jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(criteria) = 'object'),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  last_search_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE business.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES business.users,
  last_result_ids text[] NOT NULL DEFAULT '{}',
  selected_listing_id text,
  pending_question jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);

CREATE TABLE business.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES business.conversations,
  turn integer NOT NULL CHECK (turn > 0),
  sender text NOT NULL CHECK (sender IN ('user','assistant')),
  redacted_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_by_turn ON business.messages (conversation_id, turn, created_at);

CREATE TABLE business.places (
  id text PRIMARY KEY,
  name text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}',
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180)
);

CREATE TABLE business.listings (
  id text PRIMARY KEY,
  title text NOT NULL,
  area text NOT NULL,
  address_hint text,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  price_vnd bigint NOT NULL CHECK (price_vnd > 0),
  price_updated_at date NOT NULL,
  bedrooms integer NOT NULL CHECK (bedrooms >= 0),
  size_m2 numeric(10,2) NOT NULL CHECK (size_m2 > 0),
  pet_policy text NOT NULL CHECK (pet_policy IN ('none','cat_ok','dog_ok','all_ok','unknown')),
  description text NOT NULL,
  owner_id text NOT NULL REFERENCES business.users,
  contact_name text NOT NULL,
  contact_phone text NOT NULL,
  posted_at timestamptz NOT NULL,
  status text NOT NULL
);
CREATE INDEX active_listings_search ON business.listings (area, bedrooms, price_vnd)
  WHERE status = 'active';
CREATE INDEX active_listings_new ON business.listings (posted_at DESC, id)
  WHERE status = 'active';

CREATE TABLE business.viewing_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id text NOT NULL REFERENCES business.listings,
  starts_at timestamptz NOT NULL,
  is_open boolean NOT NULL DEFAULT true,
  UNIQUE (listing_id, starts_at),
  UNIQUE (listing_id, id)
);

-- Immutable card parameters. Edits invalidate the old row and issue a new token.
CREATE TABLE business.confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  conversation_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('book','send')),
  listing_id text NOT NULL REFERENCES business.listings,
  slot_id uuid,
  message_body text,
  token_hash bytea NOT NULL UNIQUE,
  payload_hash bytea NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','revoked','used')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  FOREIGN KEY (conversation_id, user_id) REFERENCES business.conversations (id, user_id),
  FOREIGN KEY (listing_id, slot_id) REFERENCES business.viewing_slots (listing_id, id),
  CHECK ((action = 'book' AND slot_id IS NOT NULL AND message_body IS NULL)
      OR (action = 'send' AND slot_id IS NULL AND coalesce(length(trim(message_body)),0) > 0)),
  CHECK ((status = 'used') = (used_at IS NOT NULL))
);

-- Each simulated action references the exact previously confirmed parameters.
CREATE TABLE business.bookings (
  confirmation_id uuid PRIMARY KEY REFERENCES business.confirmations,
  slot_id uuid NOT NULL UNIQUE REFERENCES business.viewing_slots,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE business.outbound_messages (
  confirmation_id uuid PRIMARY KEY REFERENCES business.confirmations,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE business.audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  confirmation_id uuid REFERENCES business.confirmations,
  actor_id text NOT NULL REFERENCES business.users,
  event text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The backend supplies the authenticated actor, the hashes it computed and
-- the trusted simulation clock for the listing. Token TTL uses real time.
CREATE FUNCTION business.commit_action(
  p_actor text, p_token_hash bytea, p_payload_hash bytea, p_business_time timestamptz
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  card business.confirmations%ROWTYPE;
BEGIN
  SELECT * INTO card FROM business.confirmations
    WHERE user_id = p_actor AND token_hash = p_token_hash AND payload_hash = p_payload_hash
      AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid confirmation'; END IF;

  PERFORM 1 FROM business.listings WHERE id = card.listing_id AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'inactive listing'; END IF;

  IF card.action = 'book' THEN
    PERFORM 1 FROM business.viewing_slots WHERE id = card.slot_id AND is_open
      AND starts_at > p_business_time FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'slot unavailable'; END IF;
    INSERT INTO business.bookings (confirmation_id, slot_id) VALUES (card.id, card.slot_id);
  ELSE
    INSERT INTO business.outbound_messages (confirmation_id) VALUES (card.id);
  END IF;
  UPDATE business.confirmations SET status = 'used', used_at = clock_timestamp()
    WHERE id = card.id AND expires_at > clock_timestamp();
  IF NOT FOUND THEN RAISE EXCEPTION 'expired confirmation'; END IF;
  INSERT INTO business.audit_logs (confirmation_id, actor_id, event)
    VALUES (card.id, card.user_id, card.action || '_committed');
  RETURN card.id;
END;
$$;
REVOKE ALL ON FUNCTION business.commit_action(text, bytea, bytea, timestamptz) FROM PUBLIC;

CREATE TABLE ai.evaluation_runs (
  run_id text PRIMARY KEY,
  model text NOT NULL,
  provider_host text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ai.evaluation_tasks (
  run_id text NOT NULL REFERENCES ai.evaluation_runs,
  task_id text NOT NULL,
  duration_ms bigint NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
  PRIMARY KEY (run_id, task_id)
);
CREATE TABLE ai.task_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id text NOT NULL,
  task_id text NOT NULL,
  conversation_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  plan jsonb NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, task_id) REFERENCES ai.evaluation_tasks,
  UNIQUE (run_id, task_id, id),
  UNIQUE (run_id, task_id, conversation_id, version)
);
CREATE TABLE ai.subtasks (
  plan_id uuid NOT NULL REFERENCES ai.task_plans,
  id text NOT NULL,
  status text NOT NULL,
  token_budget integer NOT NULL CHECK (token_budget >= 0),
  PRIMARY KEY (plan_id, id)
);
CREATE TABLE ai.model_calls (
  call_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id text NOT NULL,
  task_id text NOT NULL,
  turn integer NOT NULL CHECK (turn >= 0),
  agent text NOT NULL,
  purpose text NOT NULL,
  plan_id uuid,
  subtask_id text,
  retry_of uuid,
  status text NOT NULL DEFAULT 'started' CHECK (status IN ('started','success','error')),
  input_tokens integer CHECK (input_tokens >= 0),
  cached_input_tokens integer NOT NULL DEFAULT 0 CHECK (cached_input_tokens >= 0),
  output_tokens integer CHECK (output_tokens >= 0),
  usage_source text CHECK (usage_source IN ('provider','estimated')),
  latency_ms integer CHECK (latency_ms >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, task_id) REFERENCES ai.evaluation_tasks,
  FOREIGN KEY (run_id, task_id, plan_id) REFERENCES ai.task_plans (run_id, task_id, id),
  FOREIGN KEY (plan_id, subtask_id) REFERENCES ai.subtasks,
  UNIQUE (run_id, task_id, call_id),
  FOREIGN KEY (run_id, task_id, retry_of) REFERENCES ai.model_calls (run_id, task_id, call_id),
  CHECK (subtask_id IS NULL OR plan_id IS NOT NULL),
  CHECK (cached_input_tokens <= input_tokens),
  CHECK (status = 'started' OR (input_tokens IS NOT NULL AND output_tokens IS NOT NULL
      AND usage_source IS NOT NULL AND latency_ms IS NOT NULL))
);
CREATE INDEX calls_by_turn ON ai.model_calls (run_id, task_id, turn, agent);

CREATE VIEW ai.task_totals AS
SELECT t.run_id, t.task_id, count(c.call_id) AS calls,
       count(*) FILTER (WHERE c.status = 'started') AS unfinished_calls,
       coalesce(sum(c.input_tokens),0) AS input_tokens,
       coalesce(sum(c.cached_input_tokens),0) AS cached_input_tokens,
       coalesce(sum(c.output_tokens),0) AS output_tokens,
       coalesce(sum(c.input_tokens),0) + coalesce(sum(c.output_tokens),0) AS total_tokens
FROM ai.evaluation_tasks t LEFT JOIN ai.model_calls c USING (run_id, task_id)
GROUP BY t.run_id, t.task_id;

CREATE UNIQUE INDEX one_message_per_speaker ON business.messages (conversation_id, turn, sender);
CREATE INDEX by_user_recent ON business.conversations (user_id, created_at DESC);

-- Local-only runtime roles. The database has no published port.
CREATE ROLE backend_user LOGIN PASSWORD 'local-backend';
CREATE ROLE ai_service_user LOGIN PASSWORD 'local-ai';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA business TO backend_user;
GRANT SELECT, INSERT ON business.users, business.conversations, business.messages TO backend_user;
GRANT USAGE ON SCHEMA ai TO ai_service_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ai TO ai_service_user;
GRANT USAGE, CREATE ON SCHEMA checkpoint TO ai_service_user;
COMMIT;
