-- 一個人自己的手機、電腦和 AI 看到同一批旅行。還沒有登入，所以「一個人」只是一個隨機編號，不存姓名和信箱。
-- device 是手機或電腦；ai 只能走 MCP；code 是讓另一台加進來的號碼，十分鐘內用一次就失效。都只存雜湊。
CREATE TABLE people_keys (token_hash TEXT PRIMARY KEY, person_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('device', 'ai', 'code')), created_at TEXT NOT NULL);
CREATE INDEX people_keys_person ON people_keys (person_id);
CREATE TABLE people_trips (person_id TEXT NOT NULL, trip_id TEXT NOT NULL, actor_id TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('planner', 'companion', 'viewer')), created_at TEXT NOT NULL, PRIMARY KEY (person_id, trip_id));
CREATE INDEX people_trips_trip ON people_trips (trip_id);
