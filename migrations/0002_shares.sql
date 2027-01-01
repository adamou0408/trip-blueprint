-- 分享連結：存的是分享當下、已經拿掉個資的版本，之後改行程不會跟著公開。
CREATE TABLE shares (token_hash TEXT PRIMARY KEY, trip_id TEXT NOT NULL, data TEXT NOT NULL, copies INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE INDEX shares_trip ON shares (trip_id);
