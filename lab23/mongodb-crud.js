require('dotenv').config();
const { MongoClient } = require('mongodb');

async function main() {
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || 'bbmo_01_23');
    const col = db.collection('students');
    await col.deleteMany({});
    await col.createIndex({ group_name: 1 });

    console.log('=== Коллекция students (группа ББМО-01-23) ===');
    console.log('\n--- INSERT ---');
    const one = await col.insertOne({ name: 'Иван Иванов', group_name: 'ББМО-01-23', course: 2, grade: 4.5, created_at: new Date() });
    console.log('✔ Вставлен: insertedId=' + one.insertedId);

    const many = await col.insertMany([
      { name: 'Мария Петрова', group_name: 'ББМО-01-23', course: 2, grade: 3.8, created_at: new Date() },
      { name: 'Петр Сидоров', group_name: 'ББМО-01-23', course: 2, grade: 4.2, created_at: new Date() },
      { name: 'Анна Смирнова', group_name: 'ББМО-02-23', course: 1, grade: 4.9, created_at: new Date() },
      { name: 'Олег Козлов', group_name: 'ББМО-01-23', course: 1, grade: 2.5, created_at: new Date() },
      { name: 'Дмитрий Волков', group_name: 'ББМО-03-23', course: 3, grade: 2.8, created_at: new Date() },
    ]);
    console.log('✔ Вставлено ' + many.insertedCount + ' документов: insertedIds=' + Object.keys(many.insertedIds).length + ' шт.');

    console.log('\n--- SELECT ---');
    const all = await col.find({}).toArray();
    console.log('Все документы (' + all.length + '):');
    all.slice(0, 3).forEach((d) => console.log(' ', { _id: d._id, name: d.name, group_name: d.group_name, grade: d.grade }));

    const byGroup = await col.find({ group_name: 'ББМО-01-23' }).toArray();
    console.log('\nС фильтром по группе ББМО-01-23 (' + byGroup.length + '):');
    byGroup.forEach((d) => console.log(' ', { name: d.name, group_name: d.group_name, grade: d.grade }));

    const sortedPaged = await col.find({}).sort({ grade: -1 }).limit(3).skip(1).toArray();
    console.log('\nСортировка grade DESC + пагинация (limit=3, skip=1):');
    sortedPaged.forEach((d) => console.log(' ', { name: d.name, grade: d.grade }));

    const foundOne = await col.findOne({ _id: one.insertedId });
    console.log('\nfindOne по _id:', foundOne ? foundOne.name : null);

    const projected = await col.find({}, { projection: { name: 1, grade: 1, _id: 0 } }).limit(3).toArray();
    console.log('\nС проекцией (только name, grade):');
    projected.forEach((d) => console.log(' ', d));

    console.log('\n--- UPDATE ---');
    const u1 = await col.updateOne({ _id: one.insertedId }, { $set: { grade: 4.8 }, $push: { tags: 'отличник' } });
    console.log('✔ updateOne ($set + $push): matchedCount=' + u1.matchedCount + ', modifiedCount=' + u1.modifiedCount);

    await col.updateOne({ _id: one.insertedId }, { $unset: { tags: '' } });
    const u2 = await col.updateMany({ group_name: 'ББМО-01-23' }, { $inc: { course: 1 } });
    console.log('✔ updateMany (ББМО-01-23, $inc course+1): matchedCount=' + u2.matchedCount + ', modifiedCount=' + u2.modifiedCount);

    console.log('\n--- DELETE ---');
    const d1 = await col.deleteOne({ _id: one.insertedId });
    console.log('✔ deleteOne: deletedCount=' + d1.deletedCount);
    const d2 = await col.deleteMany({ grade: { $lt: 3 } });
    console.log('✔ deleteMany (grade < 3): deletedCount=' + d2.deletedCount);
  } finally {
    await client.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
