require('dotenv').config();
const mysql = require('mysql2/promise');

const metrics = { queries: 0, totalTimeMs: 0, errors: 0 };

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'student',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'bbmo_01_23',
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 10,
});

function wrapQuery(sql, params, exec = false) {
  const t0 = Date.now();
  const fn = exec ? pool.execute(sql, params) : pool.query(sql, params);
  return fn
    .then((res) => {
      const ms = Date.now() - t0;
      metrics.queries++;
      metrics.totalTimeMs += ms;
      console.log('[' + new Date().toISOString().slice(0, 19).replace('T', ' ') + '] [ББМО-01-23] ' + sql.replace(/\s+/g, ' ').slice(0, 90) + ' (' + ms + 'ms)');
      return res;
    })
    .catch((err) => {
      metrics.errors++;
      throw err;
    });
}

const db = {
  pool,
  query: (sql, params) => wrapQuery(sql, params, false),
  execute: (sql, params) => wrapQuery(sql, params, true),
  getConnection: () => pool.getConnection(),
  metrics,
};

module.exports = db;
