-- 給 AI 用的鑰匙：只能走 MCP，不能走畫面的 API；反過來也一樣。
ALTER TABLE access ADD COLUMN via TEXT NOT NULL DEFAULT 'screen' CHECK (via IN ('screen', 'ai'));
