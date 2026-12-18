const Router = require('@koa/router');
const cache = require('../middleware/cache');
const router = new Router({ prefix: '/api' });

router.get('/students/stats', async (ctx) => {
  const cached = cache.get('stats');
  if (cached) { ctx.body = cached; return; }
  const [[sum]] = await ctx.db.query('SELECT COUNT(*) AS total, ROUND(AVG(grade),2) AS averageGrade FROM students');
  const [rows] = await ctx.db.query('SELECT group_name, COUNT(*) AS cnt FROM students GROUP BY group_name');
  const byGroup = Object.fromEntries(rows.map((r) => [r.group_name, r.cnt]));
  const result = { total: sum.total, averageGrade: Number(sum.averageGrade || 0), byGroup };
  cache.set('stats', result);
  ctx.body = result;
});

router.get('/students', async (ctx) => {
  const limit = Math.min(Number(ctx.query.limit) || 10, 100);
  const offset = Math.max(Number(ctx.query.offset) || 0, 0);
  const key = 'students:' + limit + ':' + offset;
  const cached = cache.get(key);
  if (cached) { ctx.body = cached; return; }
  const [[{ total }]] = await ctx.db.query('SELECT COUNT(*) AS total FROM students');
  const [data] = await ctx.db.query('SELECT id, name, group_name, course, grade FROM students LIMIT ? OFFSET ?', [limit, offset]);
  const result = { data, pagination: { total, limit, offset, pages: Math.max(1, Math.ceil(total / limit)) } };
  cache.set(key, result);
  ctx.body = result;
});

router.get('/students/:id', async (ctx) => {
  const [rows] = await ctx.db.execute('SELECT * FROM students WHERE id = ?', [ctx.params.id]);
  if (!rows.length) { ctx.status = 404; ctx.body = { error: 'NOT_FOUND' }; return; }
  ctx.body = rows[0];
});

router.post('/students', async (ctx) => {
  const { name, group_name, course, grade } = ctx.request.body || {};
  if (!name || !group_name || !course) { ctx.status = 400; ctx.body = { error: 'VALIDATION_ERROR' }; return; }
  const [res] = await ctx.db.execute('INSERT INTO students (name, group_name, course, grade) VALUES (?,?,?,?)', [name, group_name, Number(course), grade ?? null]);
  cache.clear();
  ctx.status = 201;
  ctx.body = { id: res.insertId, name, group_name, course: Number(course), grade: grade ?? null };
});

router.post('/students/batch', async (ctx) => {
  const items = Array.isArray(ctx.request.body) ? ctx.request.body : [];
  if (!items.length) { ctx.status = 400; ctx.body = { error: 'EMPTY_BATCH' }; return; }
  const conn = await ctx.db.getConnection();
  try {
    await conn.beginTransaction();
    for (const s of items) {
      await conn.execute('INSERT INTO students (name, group_name, course, grade) VALUES (?,?,?,?)', [s.name, s.group_name, Number(s.course), s.grade ?? null]);
    }
    await conn.commit();
    cache.clear();
    ctx.status = 201;
    ctx.body = { created: items.length, transaction: 'committed' };
  } catch (err) {
    await conn.rollback();
    err.status = err.code === 'ER_BAD_NULL_ERROR' ? 400 : 500;
    throw err;
  } finally {
    conn.release();
  }
});

router.put('/students/:id', async (ctx) => {
  const { name, group_name, course, grade } = ctx.request.body || {};
  const [res] = await ctx.db.execute('UPDATE students SET name=?, group_name=?, course=?, grade=? WHERE id=?', [name, group_name, Number(course), grade ?? null, ctx.params.id]);
  cache.clear();
  ctx.body = { updated: res.affectedRows, changed: res.changedRows };
});

router.delete('/students/:id', async (ctx) => {
  const [res] = await ctx.db.execute('DELETE FROM students WHERE id = ?', [ctx.params.id]);
  cache.clear();
  ctx.body = { deleted: res.affectedRows };
});

router.get('/groups', async (ctx) => {
  const [rows] = await ctx.db.query('SELECT * FROM student_groups ORDER BY name');
  ctx.body = rows;
});

router.post('/groups', async (ctx) => {
  const { name, course } = ctx.request.body || {};
  const [res] = await ctx.db.execute('INSERT INTO student_groups (name, course) VALUES (?, ?)', [name, Number(course) || 1]);
  ctx.status = 201;
  ctx.body = { id: res.insertId, name, course: Number(course) || 1 };
});

router.get('/groups/:id/students', async (ctx) => {
  const [g] = await ctx.db.execute('SELECT name FROM student_groups WHERE id = ?', [ctx.params.id]);
  if (!g.length) { ctx.status = 404; ctx.body = { error: 'GROUP_NOT_FOUND' }; return; }
  const [rows] = await ctx.db.execute('SELECT * FROM students WHERE group_name = ?', [g[0].name]);
  ctx.body = rows;
});

router.get('/cache/stats', (ctx) => { ctx.body = cache.getStats(); });
router.get('/metrics', (ctx) => {
  const m = ctx.db.metrics;
  const c = cache.getStats();
  ctx.body = { queries: m.queries, avgTime: m.queries ? Number((m.totalTimeMs / m.queries).toFixed(2)) : 0, errors: m.errors, cacheHitRate: c.hitRate };
});

module.exports = router;
