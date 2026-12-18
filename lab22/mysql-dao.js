require('dotenv').config();
const mysql = require('mysql2/promise');

const GROUP_RE = /^ББМО-\d{2}-\d{2}$/;
const SORT_FIELDS = { name: 'name', grade: 'grade', created_at: 'created_at', id: 'id' };

class StudentDAO {
  constructor(pool) { this.pool = pool; }

  validate(data, partial = false) {
    if (!partial || data.name !== undefined) {
      if (typeof data.name !== 'string' || data.name.trim().length < 2 || data.name.trim().length > 100) {
        throw new Error('name должен быть от 2 до 100 символов');
      }
    }
    if (!partial || data.group_name !== undefined) {
      if (typeof data.group_name !== 'string' || !GROUP_RE.test(data.group_name)) {
        throw new Error('group_name должен соответствовать формату ББМО-XX-XX');
      }
    }
    if (!partial || data.course !== undefined) {
      if (!Number.isInteger(data.course) || data.course < 1 || data.course > 4) {
        throw new Error('course должен быть целым числом от 1 до 4');
      }
    }
    if (data.grade !== undefined && data.grade !== null) {
      if (typeof data.grade !== 'number' || data.grade < 0 || data.grade > 5) {
        throw new Error('grade должен быть от 0 до 5 или NULL');
      }
    }
  }

  async create(data) {
    this.validate(data);
    const [res] = await this.pool.execute(
      'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)',
      [data.name.trim(), data.group_name, data.course, data.grade ?? null]
    );
    return this.findById(res.insertId);
  }

  async findById(id) {
    const [rows] = await this.pool.execute('SELECT * FROM students WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findAll(options = {}) {
    const limit = Number(options.limit) || 10;
    const offset = Number(options.offset) || 0;
    const where = []; const params = [];
    if (options.group_name) { where.push('group_name = ?'); params.push(options.group_name); }
    if (options.course !== undefined) { where.push('course = ?'); params.push(Number(options.course)); }
    if (options.grade_min !== undefined) { where.push('grade >= ?'); params.push(Number(options.grade_min)); }
    if (options.grade_max !== undefined) { where.push('grade <= ?'); params.push(Number(options.grade_max)); }
    const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';
    const sortCol = SORT_FIELDS[options.sortBy] || 'id';
    const sortDir = String(options.sortDir).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

    const [cnt] = await this.pool.execute('SELECT COUNT(*) AS total FROM students' + whereSql, params);
    const total = cnt[0].total;
    const [rows] = await this.pool.query(
      'SELECT * FROM students' + whereSql + ' ORDER BY ' + sortCol + ' ' + sortDir + ' LIMIT ? OFFSET ?',
      [...params, limit, offset]
    );
    return { data: rows, total, page: Math.floor(offset / limit) + 1, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }
  async update(id, data) {
    this.validate(data, true);
    const fields = []; const params = [];
    for (const k of ['name', 'group_name', 'course', 'grade']) {
      if (data[k] !== undefined) { fields.push(k + ' = ?'); params.push(k === 'name' ? data[k].trim() : data[k]); }
    }
    if (!fields.length) return this.findById(id);
    params.push(id);
    await this.pool.execute('UPDATE students SET ' + fields.join(', ') + ' WHERE id = ?', params);
    return this.findById(id);
  }

  async delete(id) {
    const [res] = await this.pool.execute('DELETE FROM students WHERE id = ?', [id]);
    return res.affectedRows > 0;
  }

  async search(query) {
    const [rows] = await this.pool.execute('SELECT * FROM students WHERE name LIKE ? ORDER BY name ASC', ['%' + query + '%']);
    return rows;
  }

  async getStats() {
    const [summary] = await this.pool.query(
      'SELECT COUNT(*) AS total, ROUND(AVG(grade), 2) AS avgGrade, MIN(grade) AS minGrade, MAX(grade) AS maxGrade FROM students'
    );
    const [byGroup] = await this.pool.query('SELECT group_name, COUNT(*) AS cnt FROM students GROUP BY group_name ORDER BY group_name');
    const [byCourse] = await this.pool.query('SELECT course, COUNT(*) AS cnt FROM students GROUP BY course ORDER BY course');
    return { ...summary[0], byGroup, byCourse };
  }
}

async function main() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'student',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'bbmo_01_23',
    allowPublicKeyRetrieval: true,
    connectionLimit: 10,
  });
  const dao = new StudentDAO(pool);
  try {
    console.log('=== StudentDAO (группа ББМО-01-23) ===');
    console.log('\n--- Создание с валидацией ---');
    const created = await dao.create({ name: 'Иван Иванов', group_name: 'ББМО-01-23', course: 2, grade: 4.5 });
    console.log('✔ Создан: id=' + created.id + ', name=' + created.name);
    for (const bad of [
      { name: 'Я', group_name: 'ББМО-01-23', course: 2, grade: 4.0 },
      { name: 'Тест', group_name: 'BAD-GROUP', course: 2, grade: 4.0 },
    ]) {
      try { await dao.create(bad); } catch (e) { console.log('✖ Ошибка:', e.message); }
    }
    console.log('\n--- Пагинация ---');
    const page1 = await dao.findAll({ limit: 3, offset: 0, sortBy: 'grade', sortDir: 'DESC' });
    console.log('Всего: ' + page1.total + ', Страница: ' + page1.page + '/' + page1.totalPages);
    page1.data.forEach((s) => console.log('  id=' + s.id + ', name=' + s.name + ', group=' + s.group_name + ', grade=' + s.grade));

    console.log('\n--- Фильтры ---');
    const f1 = await dao.findAll({ group_name: 'ББМО-01-23', course: 2 });
    console.log('ББМО-01-23, 2 курс: найдено ' + f1.total);
    const f2 = await dao.findAll({ grade_min: 4.0, grade_max: 5.0 });
    console.log('Оценки 4.0-5.0: найдено ' + f2.total);

    console.log('\n--- Поиск ---');
    const found = await dao.search('Иван');
    console.log('search("Иван"): найдено ' + found.length);
    found.forEach((s) => console.log('  id=' + s.id + ', name=' + s.name));

    console.log('\n--- Статистика ---');
    const st = await dao.getStats();
    console.log('Всего:', st.total, '| Средний:', st.avgGrade, '| Мин:', st.minGrade, '| Макс:', st.maxGrade);
    console.log('По группам:', st.byGroup.map((g) => g.group_name + ': ' + g.cnt).join(', '));
    console.log('По курсам:', st.byCourse.map((c) => c.course + ' курс: ' + c.cnt).join(', '));
  } finally {
    await pool.end();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
