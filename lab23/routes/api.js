const Router = require('@koa/router');
const dao = require('../dao/studentDao');
const cache = require('../middleware/cache');
const { metrics } = require('../config/db');
const router = new Router({ prefix: '/api' });

router.get('/students/stats', async (ctx) => {
  const c = cache.get('stats'); if (c) { ctx.body = c; return; }
  const r = await dao.getStats(); cache.set('stats', r); ctx.body = r;
});
router.get('/students/search', async (ctx) => {
  ctx.body = await dao.search(String(ctx.query.q || ''));
});
router.get('/students', async (ctx) => {
  const limit = Math.min(Number(ctx.query.limit) || 10, 100);
  const offset = Math.max(Number(ctx.query.offset) || 0, 0);
  const key = 'list:' + limit + ':' + offset + ':' + (ctx.query.group_name || '');
  const c = cache.get(key); if (c) { ctx.body = c; return; }
  const r = await dao.findAll({ limit, offset, group_name: ctx.query.group_name });
  cache.set(key, r); ctx.body = r;
});
router.get('/students/:id', async (ctx) => {
  const doc = await dao.findById(ctx.params.id);
  if (!doc) { ctx.status = 404; ctx.body = { error: 'NOT_FOUND' }; return; }
  ctx.body = doc;
});
router.post('/students', async (ctx) => {
  const doc = await dao.create(ctx.request.body || {}); cache.clear(); ctx.status = 201; ctx.body = doc;
});
router.post('/students/batch', async (ctx) => {
  const items = Array.isArray(ctx.request.body) ? ctx.request.body : [];
  if (!items.length) { ctx.status = 400; ctx.body = { error: 'EMPTY_BATCH' }; return; }
  const r = await dao.batchCreate(items); cache.clear(); ctx.status = 201; ctx.body = r;
});
router.put('/students/:id', async (ctx) => {
  const r = await dao.update(ctx.params.id, ctx.request.body || {}); cache.clear(); ctx.body = r;
});
router.delete('/students/:id', async (ctx) => {
  const r = await dao.delete(ctx.params.id); cache.clear(); ctx.body = r;
});
router.get('/metrics', (ctx) => {
  ctx.body = { queries: metrics.queries, avgTime: metrics.queries ? Number((metrics.totalTimeMs / metrics.queries).toFixed(2)) : 0, errors: metrics.errors };
});

module.exports = router;
