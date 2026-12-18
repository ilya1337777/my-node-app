require('dotenv').config();
const mysql = require('mysql2/promise');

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

async function main() {
  console.log('=== Создание таблицы ===');
  await pool.query('DROP TABLE IF EXISTS students');
  await pool.query(
    'CREATE TABLE students (' +
      'id INT PRIMARY KEY AUTO_INCREMENT, ' +
      'name VARCHAR(100) NOT NULL, ' +
      'group_name VARCHAR(20) NOT NULL, ' +
      'course INT NOT NULL, ' +
      'grade DECIMAL(3,2), ' +
      'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP' +
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
  );
  console.log('✔ Таблица students создана');

  console.log('\n=== INSERT ===');
  const [singleRes] = await pool.execute(
    'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)',
    ['Иван', 'ББМО-01-23', 2, 4.5]
  );
  console.log('✔ Вставлен студент: id=' + singleRes.insertId + ', affectedRows=' + singleRes.affectedRows);

  const batch = [
    ['Мария', 'ББМО-01-23', 2, 3.8],
    ['Петр', 'ББМО-01-23', 2, 4.2],
    ['Анна', 'ББМО-02-23', 1, 4.9],
  ];
  const [batchRes] = await pool.query(
    'INSERT INTO students (name, group_name, course, grade) VALUES ?',
    [batch]
  );
  console.log('✔ Вставлено студентов пакетом: affectedRows=' + batchRes.affectedRows);

  console.log('\n=== SELECT ===');
  const [allRows] = await pool.query('SELECT id, name, group_name, course, grade FROM students');
  console.log('Все студенты:');
  for (const r of allRows) {
    console.log('  id=' + r.id + ', name=' + r.name + ', group=' + r.group_name + ', grade=' + r.grade);
  }

  const [filtered] = await pool.execute(
    'SELECT id, name, grade FROM students WHERE group_name = ? ORDER BY grade DESC',
    ['ББМО-01-23']
  );
  console.log('\nСтуденты группы ББМО-01-23 (сортировка по grade DESC):');
  for (const r of filtered) {
    console.log('  id=' + r.id + ', name=' + r.name + ', grade=' + r.grade);
  }

  const [paged] = await pool.query(
    'SELECT id, name, grade FROM students ORDER BY id ASC LIMIT ? OFFSET ?',
    [2, 1]
  );
  console.log('\nПагинация (LIMIT 2 OFFSET 1):');
  for (const r of paged) {
    console.log('  id=' + r.id + ', name=' + r.name + ', grade=' + r.grade);
  }

  console.log('\n=== UPDATE ===');
  const [upd1] = await pool.execute(
    'UPDATE students SET grade = ? WHERE id = ?',
    [4.8, singleRes.insertId]
  );
  console.log('✔ Обновлён студент id=' + singleRes.insertId + ': affectedRows=' + upd1.affectedRows + ', changedRows=' + upd1.changedRows);

  const [upd2] = await pool.execute(
    'UPDATE students SET grade = ? WHERE id = ?',
    [4.8, singleRes.insertId]
  );
  console.log('✔ Повторное обновление тем же значением: affectedRows=' + upd2.affectedRows + ', changedRows=' + upd2.changedRows);

  console.log('\n=== DELETE ===');
  const [delRes] = await pool.execute('DELETE FROM students WHERE id = ?', [singleRes.insertId]);
  console.log('✔ Удалён студент id=' + singleRes.insertId + ': affectedRows=' + delRes.affectedRows);
  // Пример удаления всей группы (осторожно!):
  // await pool.execute('DELETE FROM students WHERE group_name = ?', ['ББМО-02-23']);

  console.log('\n=== Защита от SQL-инъекции ===');
  const payload = "'; DROP TABLE students; --";
  console.log('Попытка инъекции:', JSON.stringify(payload));
  const [safeRows] = await pool.execute('SELECT * FROM students WHERE name = ?', [payload]);
  console.log('✔ Параметризованный запрос безопасен, найдено записей:', safeRows.length);
  console.log('✖ Конкатенация привела бы к выполнению: SELECT * FROM students WHERE name = \'' + payload + '\'');

  const [stillExists] = await pool.query('SELECT COUNT(*) AS cnt FROM students');
  console.log('✔ Таблица students цела, осталось записей:', stillExists[0].cnt);
}

main()
  .catch((err) => {
    console.error('Ошибка:', err.code || '', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
