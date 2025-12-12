const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const dbFilePath = path.join(__dirname, 'data', 'game.db');

let SQL;
let db;

let flushTimer = null;
function scheduleFlush() {
  if (!db) return;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const data = db.export();
    fs.writeFileSync(dbFilePath, Buffer.from(data));
  }, 250);
}

async function initSchema() {
  const distPath = path.dirname(require.resolve('sql.js/dist/sql-wasm.js'));
  SQL = await initSqlJs({ locateFile: (file) => path.join(distPath, file) });

  if (fs.existsSync(dbFilePath)) {
    const fileBuffer = fs.readFileSync(dbFilePath);
    db = new SQL.Database(new Uint8Array(fileBuffer));
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      started_at TEXT NOT NULL,
      username TEXT,
      ended_at TEXT,
      duration_ms INTEGER,
      final_score INTEGER,
      last_score INTEGER DEFAULT 0,
      user_agent TEXT,
      ip TEXT
    );
  `);

  // 兼容旧库：如果 sessions 表缺少 username 列，自动迁移
  try {
    const stmt = db.prepare('PRAGMA table_info(sessions)');
    const cols = [];
    while (stmt.step()) cols.push(stmt.getAsObject());
    stmt.free();
    const hasUsername = cols.some((c) => String(c.name) === 'username');
    if (!hasUsername) {
      db.run('ALTER TABLE sessions ADD COLUMN username TEXT');
    }
  } catch (e) {
    // ignore
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS session_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      ts TEXT NOT NULL,
      elapsed_ms INTEGER NOT NULL,
      score INTEGER NOT NULL
    );
  `);

  db.run('CREATE INDEX IF NOT EXISTS idx_session_updates_session_id ON session_updates(session_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sessions_final_score ON sessions(final_score);');

  scheduleFlush();
}

function ensureReady() {
  if (!db) throw new Error('db_not_initialized');
}

function run(sql, params = []) {
  ensureReady();
  db.run(sql, params);
  scheduleFlush();
  return Promise.resolve({ changes: 1 });
}

function get(sql, params = []) {
  ensureReady();
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    if (stmt.step()) {
      return Promise.resolve(stmt.getAsObject());
    }
    return Promise.resolve(undefined);
  } finally {
    stmt.free();
  }
}

function all(sql, params = []) {
  ensureReady();
  const stmt = db.prepare(sql);
  const rows = [];
  try {
    stmt.bind(params);
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return Promise.resolve(rows);
  } finally {
    stmt.free();
  }
}

module.exports = {
  run,
  get,
  all,
  initSchema,
};
