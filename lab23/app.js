require('dotenv').config();
const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const { connect } = require('./config/db');
const { startWatch } = require('./streams/watch');
const router = require('./routes/api');

(async () => {
  await connect();
  startWatch(Number(process.env.WS_PORT) || 3001);
  const app = new Koa();
  app.use(async (ctx, next) => {
    try { await next(); }
    catch (err) { ctx.status = err.status || 400; ctx.body = { error: err.codeName || 'ERROR', message: err.message }; }
  });
  app.use(bodyParser({ jsonLimit: '1mb' }));
  app.use(router.routes()).use(router.allowedMethods());
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log('[INFO] Koa-сервер на порту ' + port));
})();
