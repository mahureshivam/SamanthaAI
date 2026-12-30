-- SamanthaAI / NEXUS task storage schema.
-- Inspect the target D1 schema and migration history before applying this initial schema.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS nexus_tasks (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'paused', 'completed', 'failed', 'cancelled')),
  due_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_nexus_tasks_owner_created
  ON nexus_tasks(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nexus_tasks_owner_status
  ON nexus_tasks(owner_id, status);

CREATE TABLE IF NOT EXISTS nexus_task_steps (
  id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL,
  title TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES nexus_tasks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_nexus_task_steps_task_position
  ON nexus_task_steps(task_id, position);

CREATE TABLE IF NOT EXISTS nexus_task_events (
  id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES nexus_tasks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_nexus_task_events_task_created
  ON nexus_task_events(task_id, created_at DESC);
