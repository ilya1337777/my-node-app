const store = new Map();
const TTL = 60 * 1000;
function get(k) { const v = store.get(k); if (!v || Date.now() > v.exp) { store.delete(k); return null; } return v.val; }
function set(k, val) { store.set(k, { val, exp: Date.now() + TTL }); }
function clear() { store.clear(); }
module.exports = { get, set, clear };
