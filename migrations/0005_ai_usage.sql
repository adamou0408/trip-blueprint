-- 真的 Claude 花了多少。先佔位再結帳，同時好幾個人用也不會超過上限。person 是隨機編號；不存對話，也不存是哪一趟。
-- micros 是百萬分之一美元。held 是還沒結帳，先照最多的算。
CREATE TABLE ai_usage (id TEXT PRIMARY KEY, at TEXT NOT NULL, month TEXT NOT NULL, day TEXT NOT NULL, person TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('chat', 'fill')), state TEXT NOT NULL CHECK (state IN ('held', 'done')), micros INTEGER NOT NULL, tokens_in INTEGER NOT NULL DEFAULT 0, tokens_out INTEGER NOT NULL DEFAULT 0, searches INTEGER NOT NULL DEFAULT 0);
CREATE INDEX ai_usage_month ON ai_usage (month, person, day);
