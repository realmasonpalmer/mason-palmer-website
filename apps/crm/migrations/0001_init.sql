PRAGMA foreign_keys = ON;
CREATE TABLE people (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE applications (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  program TEXT NOT NULL CHECK (program IN ('restore','music','business')),
  submitted_name TEXT NOT NULL,
  goal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','accepted','declined')),
  submitted_at TEXT NOT NULL
);
CREATE INDEX applications_person ON applications(person_id,submitted_at);
CREATE INDEX applications_program ON applications(program,person_id);
CREATE TABLE bookings (
  event_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('booked','canceled')),
  updated_at TEXT NOT NULL
);
CREATE INDEX bookings_person ON bookings(person_id,starts_at);
CREATE TABLE integrations (key TEXT PRIMARY KEY, value TEXT NOT NULL);
