const fs = require('fs');
const path = require('path');
const db = require('../config/db');

async function ensureTable() {
  await db.query('CREATE TABLE IF NOT EXISTS migrations (id INT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(255) NOT NULL UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB');
}

async function run() {
  await ensureTable();
  const rollback = process.argv.includes('--rollback');
  if (rollback) {
    const [rows] = await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1');
    if (!rows.length) { console.log('[INFO] Нет миграций для отката'); return; }
    const last = rows[0].name;
    const dropTable = last.includes('groups') ? 'student_groups' : 'students';
    await db.query('DROP TABLE IF EXISTS ' + dropTable);
    await db.execute('DELETE FROM migrations WHERE name = ?', [last]);
    console.log('[INFO] Откачена миграция:', last);
    return;
  }
  const dir = __dirname;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const [applied] = await db.query('SELECT name FROM migrations');
  const set = new Set(applied.map((r) => r.name));
  let count = 0;
  for (const f of files) {
    if (set.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '');
    for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) {
      await db.query(stmt);
    }
    await db.execute('INSERT INTO migrations (name) VALUES (?)', [f]);
    console.log('[INFO] Применена миграция:', f);
    count++;
  }
  console.log('[INFO] Миграции применены:', count);
}

run().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.pool.end());
