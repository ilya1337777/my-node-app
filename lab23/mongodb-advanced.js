require('dotenv').config();
const { MongoClient } = require('mongodb');

async function main() {
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || 'bbmo_01_23');
    const col = db.collection('adv_students');
    const groups = db.collection('groups');

    await col.drop().catch(() => {});
    await groups.drop().catch(() => {});
    await groups.insertMany([
      { name: 'ББМО-01-23', curator: 'Иванов И.И.' },
      { name: 'ББМО-02-23', curator: 'Петров П.П.' },
      { name: 'ББМО-03-23', curator: 'Сидоров С.С.' },
    ]);

    const TOTAL = 50000;
    console.log('Генерация ' + TOTAL + ' документов...');
    const gNames = ['ББМО-01-23', 'ББМО-02-23', 'ББМО-03-23'];
    const firstNames = ['Иван', 'Мария', 'Петр', 'Анна', 'Олег', 'Елена', 'Дмитрий'];
    for (let s = 0; s < TOTAL; s += 5000) {
      const batch = [];
      for (let i = 0; i < 5000; i++) {
        const idx = s + i;
        batch.push({
          name: firstNames[idx % firstNames.length] + ' Студент' + idx,
          group_name: gNames[idx % 3],
          course: (idx % 4) + 1,
          grade: Number((2.5 + (idx % 26) * 0.1).toFixed(2)),
          email: 'student' + idx + '@lab.local',
        });
      }
      await col.insertMany(batch);
    }

    console.log('\n=== Курсоры ===');
    const cursor1 = col.find({}).batchSize(1000);
    const firstDoc = await cursor1.next();
    console.log('cursor.next():', firstDoc.name);
    let count = 1;
    const t0 = Date.now();
    for await (const _ of cursor1) count++;
    const memStream = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);
    await cursor1.close();
    console.log('for await: получено ' + count + ' за ' + ((Date.now() - t0) / 1000).toFixed(2) + ' сек, память: ' + memStream + ' МБ');

    const m0 = process.memoryUsage().heapUsed / 1024 / 1024;
    const arr = await col.find({}).toArray();
    const m1 = process.memoryUsage().heapUsed / 1024 / 1024;
    console.log('toArray(): загружено разом ' + arr.length + ', память: ' + m1.toFixed(1) + ' МБ (+' + Math.max(0, m1 - m0).toFixed(1) + ' МБ)');
    console.log('\n=== Агрегации ===');
    const avgByGroup = await col.aggregate([
      { $group: { _id: '$group_name', avgGrade: { $avg: '$grade' }, students: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).toArray();
    console.log('Средний балл по группам:');
    avgByGroup.forEach((g) => console.log('  ' + g._id + ': ' + g.avgGrade.toFixed(2) + ' (' + g.students + ' чел.)'));

    const byCourse = await col.aggregate([
      { $group: { _id: '$course', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).toArray();
    console.log('\nКоличество по курсам:');
    byCourse.forEach((c) => console.log('  ' + c._id + ' курс: ' + c.count));

    const joined = await col.aggregate([
      { $group: { _id: '$group_name', students: { $sum: 1 } } },
      { $lookup: { from: 'groups', localField: '_id', foreignField: 'name', as: 'info' } },
      { $project: { _id: 0, group_name: '$_id', students: 1, curator: { $arrayElemAt: ['$info.curator', 0] } } },
    ]).toArray();
    console.log('\n$lookup (JOIN с groups):');
    joined.forEach((j) => console.log(' ', j));

    console.log('\n=== Индексы и explain() ===');
    const expBefore = await col.find({ group_name: 'ББМО-01-23', grade: { $gte: 4.9 } }).explain('executionStats');
    console.log('explain() БЕЗ индекса: time=' + expBefore.executionStats.executionTimeMillis + ' мс, docsExamined=' + expBefore.executionStats.totalDocsExamined);

    await col.createIndex({ group_name: 1 });
    await col.createIndex({ group_name: 1, grade: -1 });
    await col.createIndex({ email: 1 }, { unique: true });
    console.log('✔ Созданы индексы: group_name_1, group_name_1_grade_-1, email_1 (unique)');

    const expAfter = await col.find({ group_name: 'ББМО-01-23', grade: { $gte: 4.9 } }).explain('executionStats');
    console.log('explain() С индексом: time=' + expAfter.executionStats.executionTimeMillis + ' мс, docsExamined=' + expAfter.executionStats.totalDocsExamined);

    console.log('\n=== Текстовый поиск ===');
    await col.createIndex({ name: 'text' });
    const textRes = await col.find(
      { $text: { $search: 'Иван' } },
      { projection: { name: 1, score: { $meta: 'textScore' }, _id: 0 } }
    ).sort({ score: { $meta: 'textScore' } }).limit(3).toArray();
    const textCount = await col.countDocuments({ $text: { $search: 'Иван' } });
    console.log('find({ $text: { $search: "Иван" } }): найдено ' + textCount);
    console.log('Топ-1:', textRes[0]);
  } finally {
    await client.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
