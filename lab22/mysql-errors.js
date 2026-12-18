require('dotenv').config();
const mysqlPromise = require('mysql2/promise');
const mysqlCallback = require('mysql2');
const baseConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'student',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'bbmo_01_23',
  allowPublicKeyRetrieval: true,
};
function createManagedPool() {
  const p = mysqlPromise.createPool({ ...baseConfig, waitForConnections: true, connectionLimit: 10 });
  p.pool.on('error', (err) => {
    console.error('[POOL ERROR]', err.code || err.message);
    if (err.code === 'PROTOCOL_CONNECTION_LOST' || err.fatal) {
      console.log('[POOL] Пересоздание пула...');
      pool = createManagedPool();
    }
  });
  return p;
}
let pool = createManagedPool();
async function demoErrors() {
  console.log('=== Демонстрация ошибок ===');
  try { const c = await mysqlPromise.createConnection({ ...baseConfig, port: 9999, connectTimeout: 2000 }); await c.end(); }
  catch (e) { console.log('[' + e.code + '] Сервер недоступен: localhost:9999'); }
  try { const c = await mysqlPromise.createConnection({ ...baseConfig, password: 'wrong' }); await c.end(); }
  catch (e) { console.log('[' + e.code + '] Неверный пароль для ' + baseConfig.user); }
  try { await pool.query('SELECT * FRM students'); }
  catch (e) { console.log('[' + e.code + '] Синтаксическая ошибка: SELECT * FRM students'); }
  try { await pool.execute('INSERT INTO students (id,name,group_name,course,grade) VALUES (?,?,?,?,?)', [2,'Дубль','ББМО-01-23',2,4]); }
  catch (e) { console.log('[' + e.code + '] Дублирование ключа: id=2'); }
  try { await pool.execute('INSERT INTO students (name,group_name,course,grade) VALUES (?,?,?,?)', [null,'ББМО-01-23',2,4]); }
  catch (e) { console.log('[' + e.code + '] NULL в NOT NULL столбце: name'); }
  try {
    await pool.query('DROP TABLE IF EXISTS fk_child, fk_parent');
    await pool.query('CREATE TABLE fk_parent (id INT PRIMARY KEY) ENGINE=InnoDB');
    await pool.query('CREATE TABLE fk_child (id INT PRIMARY KEY, parent_id INT NOT NULL, FOREIGN KEY (parent_id) REFERENCES fk_parent(id)) ENGINE=InnoDB');
    await pool.execute('INSERT INTO fk_child (id,parent_id) VALUES (?,?)', [1, 999]);
  } catch (e) { console.log('[' + e.code + '] Нарушение внешнего ключа: parent_id=999'); }
  finally { await pool.query('DROP TABLE IF EXISTS fk_child, fk_parent'); }
}
async function demoStreaming() {
  console.log('\n=== Обработка ошибок пула ===');
  const fe = new Error('Connection lost'); fe.code = 'PROTOCOL_CONNECTION_LOST'; fe.fatal = true;
  pool.pool.emit('error', fe);
  await pool.query('CREATE TABLE IF NOT EXISTS big_data (id INT PRIMARY KEY AUTO_INCREMENT, label VARCHAR(64) NOT NULL, value DECIMAL(10,2) NOT NULL) ENGINE=InnoDB');
  const [cnt] = await pool.query('SELECT COUNT(*) AS c FROM big_data');
  if (cnt[0].c < 100000) {
    console.log('\nГенерация 100 000 записей в big_data...');
    await pool.query('TRUNCATE TABLE big_data');
    for (let s = 0; s < 100000; s += 5000) {
      const b = [];
      for (let i = 0; i < 5000; i++) b.push(['row_' + (s + i + 1), Number((Math.random() * 100).toFixed(2))]);
      await pool.query('INSERT INTO big_data (label, value) VALUES ?', [b]);
    }
  }
  console.log('\n=== Потоковый запрос ===');
  const cbPool = mysqlCallback.createPool({ ...baseConfig, connectionLimit: 2 });
  const t0 = Date.now(); let n = 0; let peak = 0;
  await new Promise((res, rej) => {
    const st = cbPool.query('SELECT * FROM big_data').stream();
    st.on('data', () => {
      n++;
      if (n % 10000 === 0) {
        const m = process.memoryUsage().heapUsed / 1024 / 1024;
        if (m > peak) peak = m;
        if (n === 10000 || n === 50000 || n === 100000) console.log('[STREAM] Получено: ' + n + ' (' + Math.round(n / 1000) + '%)');
      }
    });
    st.on('error', rej); st.on('end', res);
  });
  console.log('✔ Обработано ' + n + ' за ' + ((Date.now() - t0) / 1000).toFixed(2) + ' сек, пик памяти: ' + peak.toFixed(1) + ' МБ');
  await new Promise((r) => cbPool.end(r));
  console.log('\nСравнение: SELECT целиком');
  const m0 = process.memoryUsage().heapUsed / 1024 / 1024;
  const [all] = await pool.query('SELECT * FROM big_data');
  const m1 = process.memoryUsage().heapUsed / 1024 / 1024;
  console.log('Получено разом: ' + all.length + ', память: ' + m1.toFixed(1) + ' МБ (+' + Math.max(0, m1 - m0).toFixed(1) + ' МБ)');
}
async function demoTx() {
  console.log('\n=== Транзакция (COMMIT) ===');
  const c1 = await pool.getConnection(); let ids = [];
  try {
    await c1.beginTransaction();
    const [r1] = await c1.execute('INSERT INTO students (name,group_name,course,grade) VALUES (?,?,?,?)', ['Сергей','ББМО-01-23',2,4.3]);
    const [r2] = await c1.execute('INSERT INTO students (name,group_name,course,grade) VALUES (?,?,?,?)', ['Ольга','ББМО-01-23',2,4.6]);
    ids = [r1.insertId, r2.insertId];
    await c1.commit();
    console.log('✔ INSERT 1 и 2 выполнены, COMMIT успешен (id: ' + ids.join(', ') + ')');
  } catch (e) { await c1.rollback(); console.log('✖ Rollback:', e.code); }
  finally { c1.release(); console.log('Соединение возвращено в пул'); }
  console.log('\n=== Транзакция (ROLLBACK) ===');
  const c2 = await pool.getConnection();
  try {
    await c2.beginTransaction();
    await c2.execute('INSERT INTO students (name,group_name,course,grade) VALUES (?,?,?,?)', ['Врем1','ББМО-01-23',2,3.5]);
    console.log('✔ INSERT 1 выполнен');
    await c2.execute('INSERT INTO students (name,group_name,course,grade) VALUES (?,?,?,?)', ['Врем2','ББМО-01-23',2,3.6]);
    console.log('✔ INSERT 2 выполнен');
    await c2.execute('INSERT INTO students (id,name,group_name,course,grade) VALUES (?,?,?,?,?)', [ids[0],'Дубль','ББМО-01-23',2,3.0]);
    await c2.commit();
  } catch (e) { await c2.rollback(); console.log('✖ INSERT 3 не выполнен (' + e.code + '), ROLLBACK выполнен'); }
  finally { c2.release(); console.log('Соединение возвращено в пул'); }
}
(async () => {
  try { await demoErrors(); await demoStreaming(); await demoTx(); }
  catch (e) { console.error(e); process.exitCode = 1; }
  finally { await pool.end(); }
})();
