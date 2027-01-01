-- 只做一次：在共用的主機上，替這個 App 開獨立的資料庫和帳號。不碰其他資料庫。
-- 用主機的管理帳號在 psql 執行；密碼在執行時輸入，不寫在檔案裡。
CREATE ROLE tripblueprint LOGIN CONNECTION LIMIT 5;
\password tripblueprint
GRANT tripblueprint TO CURRENT_USER;
CREATE DATABASE tripblueprint OWNER tripblueprint;
REVOKE ALL ON DATABASE tripblueprint FROM PUBLIC;
