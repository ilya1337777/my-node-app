require('dotenv').config();
const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const errorMw = require('./middleware/error');
const dbMw = require('./middleware/db');
const router = require('./routes/api');

const app = new Koa();
app.use(errorMw);
app.use(bodyParser({ jsonLimit: '1mb' }));
app.use(dbMw);
app.use(router.routes()).use(router.allowedMethods());

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
  console.log('[INFO] Пул MySQL создан (лимит: 10)');
  console.log('[INFO] Koa-сервер запущен на порту ' + PORT);
  console.log('[INFO] Группа: ББМО-01-23');
});
