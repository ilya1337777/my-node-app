require('dotenv').config();
const { MongoClient } = require('mongodb');

const metrics = { queries: 0, totalTimeMs: 0, errors: 0 };
let client, db;

async function connect() {
  if (db) return { client, db, metrics };
  client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  db = client.db(process.env.DB_NAME || 'bbmo_01_23');
  console.log('[INFO] MongoDB подключена:', db.databaseName);

  const cols = await db.listCollections({ name: 'api_students' }).toArray();
  if (!cols.length) {
    await db.createCollection('api_students', {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['name', 'group_name', 'course'],
          properties: {
            name: { bsonType: 'string', minLength: 2, maxLength: 100 },
            group_name: { bsonType: 'string' },
            course: { bsonType: 'int', minimum: 1, maximum: 4 },
            grade: { bsonType: ['double', 'int', 'null'], minimum: 0, maximum: 5 },
          },
        },
      },
    });
  }
  const col = db.collection('api_students');
  await col.createIndex({ group_name: 1 });
  await col.createIndex({ name: 'text' });
  console.log('[INFO] Индексы созданы: group_name_1, name_text');
  return { client, db, metrics };
}

function logOp(op, ms) {
  metrics.queries++;
  metrics.totalTimeMs += ms;
  console.log('[' + new Date().toISOString().slice(0, 19).replace('T', ' ') + '] [ББМО-01-23] ' + op + ' (' + ms + 'ms)');
}

module.exports = { connect, getClient: () => client, getDb: () => db, metrics, logOp };
