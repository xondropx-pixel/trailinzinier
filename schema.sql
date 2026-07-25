-- TRAILINŽINIER - D1 schema

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  points_json TEXT NOT NULL,      -- [[lat,lng],...] trasa
  width_m REAL DEFAULT 1.2,       -- šírka trailu
  max_grade_pct REAL DEFAULT 8,   -- cieľový max. sklon pri optimalizácii nivelety
  notes TEXT
);

CREATE TABLE IF NOT EXISTS features (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  type TEXT NOT NULL,             -- 'jump' | 'berm' | 'drain' | 'rockgarden' ...
  position_idx INTEGER NOT NULL,  -- index bodu na trase, kde sa feature nachádza
  params_json TEXT NOT NULL,      -- vstupné parametre (speed, angle, gap, ...)
  result_json TEXT,               -- vypočítaný výsledok (EFH, landing point, ...)
  created_at INTEGER NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);
