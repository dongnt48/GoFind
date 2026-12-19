CREATE TABLE IF NOT EXISTS business.execution_log (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  browser_id text NOT NULL,
  snapshot jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS executions_by_browser ON business.execution_log(browser_id, sequence);
GRANT SELECT, INSERT, UPDATE(snapshot) ON business.execution_log TO backend_user;
