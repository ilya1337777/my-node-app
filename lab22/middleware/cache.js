const store = new Map();
const TTL = 60 * 1000;
const stats = { hits: 0, misses: 0 };

function get(key) {
  const item = store.get(key);
  if (!item || Date.now() > item.expires) {
    if (item) store.delete(key);
    stats.misses++;
    return null;
  }
  stats.hits++;
  return item.value;
}
function set(key, value) { store.set(key, { value, expires: Date.now() + TTL }); }
function clear() { store.clear(); }
function getStats() {
  const total = stats.hits + stats.misses;
  return { ...stats, size: store.size, hitRate: total ? Number((stats.hits / total).toFixed(2)) : 0 };
}
module.exports = { get, set, clear, getStats };
