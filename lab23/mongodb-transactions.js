require('dotenv').config();
const { MongoClient, ReadPreference } = require('mongodb');

async function main() {
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || 'bbmo_01_23');
    const col = db.collection('tx_students');
    await col.deleteMany({});

    console.log('=== Реплика-сет ===');
    const rs = await db.admin().command({ replSetGetStatus: 1 });
    console.log('✔ Реплика-сет:', rs.set);
    for (const m of rs.members) {
      console.log('✔ Узел:', m.name, '(' + m.stateStr + ')');
    }

    console.log('\n=== Транзакция (успех) ===');
    const s1 = client.startSession();
    let id1, id2;
    try {
      s1.startTransaction();
      console.log('[BEGIN] Транзакция начата');
      const r1 = await col.insertOne({ name: 'Иван', group_name: 'ББМО-01-23', course: 2, grade: 4.5 }, { session: s1 });
      const r2 = await col.insertOne({ name: 'Мария', group_name: 'ББМО-01-23', course: 2, grade: 4.1 }, { session: s1 });
      id1 = r1.insertedId; id2 = r2.insertedId;
      await col.updateOne({ _id: id1 }, { $set: { grade: 4.8 } }, { session: s1 });
      await s1.commitTransaction();
      console.log('[COMMIT] 2 INSERT + 1 UPDATE зафиксированы');
    } catch (e) {
      await s1.abortTransaction();
      console.log('[ABORT]', e.message);
    } finally {
      await s1.endSession();
    }

    console.log('\n=== Транзакция (откат) ===');
    const s2 = client.startSession();
    try {
      s2.startTransaction();
      console.log('[BEGIN] Транзакция начата');
      await col.insertOne({ name: 'Петр', group_name: 'ББМО-01-23', course: 2, grade: 3.9 }, { session: s2 });
      console.log('[INSERT] Петр (внутри транзакции)');
      await col.insertOne({ _id: id2, name: 'Дубликат', group_name: 'ББМО-01-23', course: 2, grade: 3.0 }, { session: s2 });
      await s2.commitTransaction();
    } catch (e) {
      await s2.abortTransaction();
      console.log('[ABORT] Дубликат (' + e.codeName + ') — транзакция отменена');
    } finally {
      await s2.endSession();
    }
    const cntAfter = await col.countDocuments();
    console.log('Проверка: документов в БД = ' + cntAfter + ' (Петр не добавлен)');

    console.log('\n=== Change Streams ===');
    const stream = col.watch([], { fullDocument: 'updateLookup' });
    console.log('[WATCH] Отслеживание коллекции tx_students');
    const reader = (async () => {
      for await (const ch of stream) {
        const doc = ch.fullDocument;
        console.log('[CHANGE] ' + ch.operationType + ':', doc ? { name: doc.name, grade: doc.grade } : ch.documentKey);
      }
    })().catch(() => {});

    await new Promise((r) => setTimeout(r, 300));
    const ins = await col.insertOne({ name: 'Анна', group_name: 'ББМО-01-23', course: 1, grade: 4.7 });
    await col.updateOne({ _id: ins.insertedId }, { $set: { grade: 5.0 } });
    await col.deleteOne({ _id: ins.insertedId });
    await new Promise((r) => setTimeout(r, 500));
    await stream.close();
    await reader;
    console.log('[WATCH] Stream закрыт');

    console.log('\n=== Read Preference ===');
    for (const [label, pref] of [
      ['primary', ReadPreference.PRIMARY],
      ['secondaryPreferred', ReadPreference.SECONDARY_PREFERRED],
      ['nearest', ReadPreference.NEAREST],
    ]) {
      const t0 = Date.now();
      await col.find({}, { readPreference: pref }).toArray();
      console.log(label + ': ' + (Date.now() - t0) + ' мс');
    }
  } finally {
    await client.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
