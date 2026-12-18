require('dotenv').config();
const { MongoClient } = require('mongodb');

const badUri = process.argv.includes('--bad-uri');
const uri = badUri ? 'mongodb://localhost:27099/bbmo_01_23' : (process.env.MONGO_URI || 'mongodb://localhost:27017/bbmo_01_23');
const dbName = process.env.DB_NAME || 'bbmo_01_23';

async function main() {
  console.log('=== Подключение к MongoDB ===');
  const client = new MongoClient(uri, {
    heartbeatFrequencyMS: 2000,
    serverSelectionTimeoutMS: badUri ? 3000 : 10000,
  });

  client.on('serverHeartbeatSucceeded', () => {
    console.log('[HEARTBEAT] Успешно:', new Date().toISOString());
  });
  client.on('serverHeartbeatFailed', (ev) => {
    console.log('[HEARTBEAT] Ошибка:', new Date().toISOString(), ev.failure.message);
  });

  try {
    await client.connect();
    const db = client.db(dbName);
    await db.command({ ping: 1 });
    console.log('✔ Подключение установлено');

    const buildInfo = await db.admin().command({ buildInfo: 1 });
    console.log('Версия MongoDB:', buildInfo.version);
    console.log('База данных:', dbName);

    console.log('\n=== Информация о сервере ===');
    const dbs = await db.admin().listDatabases();
    console.log('Список БД:');
    for (const d of dbs.databases) console.log('  - ' + d.name);

    const cols = await db.listCollections().toArray();
    console.log('\nКоллекции в ' + dbName + ':');
    if (!cols.length) console.log('  (пусто — БД создаётся лениво при первой вставке)');
    else for (const c of cols) console.log('  - ' + c.name);

    console.log('\n=== Heartbeat ===');
    await new Promise((r) => setTimeout(r, 4500));
    console.log('✔ Соединение стабильно');
  } catch (err) {
    console.error('[ERROR]', err.name + ':', err.message);
    process.exitCode = 1;
  } finally {
    await client.close();
    console.log('✖ Соединение закрыто');
  }
}

main();
