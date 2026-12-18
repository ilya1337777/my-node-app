const WebSocket = require('ws');
const { getDb } = require('../config/db');

function startWatch(wsPort = 3001) {
  const wss = new WebSocket.Server({ port: wsPort });
  wss.on('connection', (ws) => {
    console.log('[WS] Подключен клиент');
    ws.send(JSON.stringify({ event: 'connected' }));
  });
  const broadcast = (msg) => {
    const data = JSON.stringify(msg);
    wss.clients.forEach((c) => { if (c.readyState === WebSocket.OPEN) c.send(data); });
  };
  const stream = getDb().collection('api_students').watch([], { fullDocument: 'updateLookup' });
  console.log('[INFO] Change Stream запущен');
  console.log('[INFO] WebSocket на порту ' + wsPort);
  (async () => {
    for await (const ch of stream) {
      const payload = { op: ch.operationType, doc: ch.fullDocument || ch.documentKey };
      console.log('[CHANGE]', ch.operationType, payload.doc.name || payload.doc._id || '');
      broadcast(payload);
    }
  })().catch(() => {});
  return { wss, stream };
}
module.exports = { startWatch };
