CREATE TABLE IF NOT EXISTS practice_booking_horizon(
  id INTEGER PRIMARY KEY CHECK(id=1),
  weeks INTEGER NOT NULL
);
