-- 家庭共享购物清单 · D1 数据库结构
-- 执行：npx wrangler d1 execute shopping-list-db --remote --file web/functions/api/schema.sql

-- 家庭房间
CREATE TABLE IF NOT EXISTS houses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  created_by TEXT
);

-- 家庭成员
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  house_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token TEXT NOT NULL,
  joined_at TEXT NOT NULL,
  FOREIGN KEY(house_id) REFERENCES houses(id)
);

-- 分类
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  house_id TEXT NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT,
  sort INTEGER DEFAULT 0,
  FOREIGN KEY(house_id) REFERENCES houses(id)
);

-- 清单项目
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  house_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT DEFAULT 'other',
  qty TEXT DEFAULT '1',
  note TEXT DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  done_at TEXT,
  added_by TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(house_id) REFERENCES houses(id)
);

-- 操作日志
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  house_id TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT,
  actor TEXT,
  at TEXT NOT NULL,
  FOREIGN KEY(house_id) REFERENCES houses(id)
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_items_house
  ON items(house_id, done, updated_at);

CREATE INDEX IF NOT EXISTS idx_history_house_time
  ON history(house_id, at DESC);

CREATE INDEX IF NOT EXISTS idx_members_house
  ON members(house_id);

CREATE INDEX IF NOT EXISTS idx_categories_house
  ON categories(house_id);