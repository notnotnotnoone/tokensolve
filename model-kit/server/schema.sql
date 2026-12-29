CREATE TABLE IF NOT EXISTS figures (
  day TEXT NOT NULL,
  sender TEXT NOT NULL,
  plan TEXT NOT NULL,
  kind TEXT NOT NULL,
  value REAL NOT NULL,
  PRIMARY KEY (day, sender, plan, kind)
);
