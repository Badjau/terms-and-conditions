CREATE TABLE attempts (bucket TEXT PRIMARY KEY, minute INTEGER NOT NULL, hits INTEGER NOT NULL);
CREATE INDEX attempts_minute ON attempts(minute);
