require('dotenv').config();
const mysql = require('mysql2/promise');

const badPass = process.argv.includes('--bad-pass');

const config = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'student',
  password: badPass ? 'wrong_password' : process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'bbmo_01_23',
  allowPublicKeyRetrieval: true,
};

function handleError(err) {
  if (err.code === 'ECONNREFUSED') {
    console.error('[ECONNREFUSED] Сервер MySQL недоступен:', config.host + ':' + config.port);
  } else if (err.code === 'ER_ACCESS_DENIED_ERROR') {
    console.error('[ER_ACCESS_DENIED_ERROR] Неверный пароль или нет доступа для пользователя', config.user);
  } else {
    console.error('[' + (err.code || 'ERROR') + ']', err.message);
  }
}

async function runSingleConnection() {
  console.log('=== Одиночное соединение ===');
  let connection;
  try {
    connection = await mysql.createConnection(config);
    console.log('✔ Подключение установлено');
    const [rows] = await connection.query(
      'SELECT VERSION() AS version, DATABASE() AS db, CURRENT_USER() AS user'
    );
    const info = rows[0];
    console.log('Версия MySQL:', info.version);
    console.log('Текущая БД:', info.db);
    console.log('Пользователь:', info.user);
  } catch (err) {
    handleError(err);
    throw err;
  } finally {
    if (connection) {
      await connection.end();
      console.log('✖ Соединение закрыто');
    }
  }
}

async function runPoolConnection() {
  console.log('\n=== Пул соединений ===');
  const pool = mysql.createPool({
    ...config,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });

  try {
    console.log('✔ Пул создан (лимит: 10)');
    const [rows] = await pool.query(
      'SELECT VERSION() AS version, DATABASE() AS db, CURRENT_USER() AS user'
    );
    const info = rows[0];
    console.log('Версия MySQL:', info.version);
    console.log('Текущая БД:', info.db);
    console.log('Пользователь:', info.user);
    console.log('Лимит соединений в пуле: 10');
    console.log('✔ Пул готов к работе');
  } catch (err) {
    handleError(err);
    throw err;
  } finally {
    await pool.end();
  }
}

(async () => {
  try {
    await runSingleConnection();
    await runPoolConnection();
  } catch {
    process.exit(1);
  }
})();

