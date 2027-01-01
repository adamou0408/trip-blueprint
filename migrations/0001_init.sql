-- 格式只增加、不刪改，退回舊版程式時資料仍然能用。
CREATE TABLE trips (id TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
-- 每個版本只能有一筆紀錄；兩個人同時改，第二筆會失敗，整批退回。
CREATE TABLE trip_log (trip_id TEXT NOT NULL, version INTEGER NOT NULL, entry TEXT NOT NULL, PRIMARY KEY (trip_id, version));
-- 只存鑰匙的雜湊，資料庫外流也不能直接拿來開行程。
CREATE TABLE access (token_hash TEXT PRIMARY KEY, trip_id TEXT NOT NULL, actor_id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('planner', 'companion', 'viewer')), created_at TEXT NOT NULL);
CREATE INDEX access_trip ON access (trip_id);
CREATE FUNCTION log_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'log is append-only'; END $$;
CREATE TRIGGER trip_log_no_update BEFORE UPDATE ON trip_log FOR EACH ROW EXECUTE FUNCTION log_is_append_only();
