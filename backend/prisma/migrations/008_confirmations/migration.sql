BEGIN;
ALTER TABLE business.confirmations ADD COLUMN IF NOT EXISTS origin_turn integer NOT NULL DEFAULT 1;
ALTER TABLE business.confirmations ADD COLUMN IF NOT EXISTS plan_version bigint;
ALTER TABLE business.confirmations ADD COLUMN IF NOT EXISTS supersedes uuid;
ALTER TABLE business.audit_logs ADD COLUMN IF NOT EXISTS details jsonb;
CREATE INDEX IF NOT EXISTS confirmations_by_conversation ON business.confirmations(conversation_id, origin_turn);
GRANT SELECT, INSERT ON business.confirmations TO backend_user;
GRANT UPDATE (status, token_hash, expires_at) ON business.confirmations TO backend_user;
REVOKE SELECT ON business.bookings, business.outbound_messages FROM backend_user;
GRANT SELECT ON business.audit_logs TO backend_user;
CREATE OR REPLACE FUNCTION business.commit_action(
  p_actor text, p_token_hash bytea, p_payload_hash bytea, p_business_time timestamptz
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  card business.confirmations%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock_shared(77180203);
  SELECT * INTO card FROM business.confirmations
    WHERE user_id = p_actor AND token_hash = p_token_hash AND payload_hash = p_payload_hash
      AND status = 'pending' AND expires_at > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid confirmation'; END IF;
  PERFORM 1 FROM business.listings WHERE id = card.listing_id AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'inactive listing'; END IF;
  IF card.action = 'book' THEN
    UPDATE business.viewing_slots SET is_open = false
      WHERE id = card.slot_id AND listing_id = card.listing_id AND is_open AND starts_at > p_business_time;
    IF NOT FOUND THEN RAISE EXCEPTION 'slot unavailable'; END IF;
    INSERT INTO business.bookings (confirmation_id, slot_id) VALUES (card.id, card.slot_id);
  ELSE
    INSERT INTO business.outbound_messages (confirmation_id) VALUES (card.id);
  END IF;
  UPDATE business.confirmations SET status = 'used', used_at = clock_timestamp()
    WHERE id = card.id AND status = 'pending' AND expires_at > clock_timestamp();
  IF NOT FOUND THEN RAISE EXCEPTION 'expired confirmation'; END IF;
  INSERT INTO business.audit_logs (confirmation_id, actor_id, event, details)
    VALUES (card.id, card.user_id, card.action || '_committed',
      jsonb_build_object('card_id', card.id, 'conversation_id', card.conversation_id, 'listing_id', card.listing_id,
        'slot_id', card.slot_id, 'payload_digest', encode(card.payload_hash, 'hex')));
  RETURN card.id;
END;
$$;
REVOKE ALL ON FUNCTION business.commit_action(text, bytea, bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business.commit_action(text, bytea, bytea, timestamptz) TO backend_user;
COMMIT;
