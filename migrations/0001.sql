CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  submitted TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  record TEXT NOT NULL,
  client_status TEXT NOT NULL DEFAULT 'pending',
  admin_status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE settings (id INTEGER PRIMARY KEY, encrypted TEXT NOT NULL);
