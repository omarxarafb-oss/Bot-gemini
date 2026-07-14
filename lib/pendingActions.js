// Tracks a single pending "reply with a number" flow per chat (app-search
// results list, game menu, in-progress game, etc). Kept in memory only --
// if the bot restarts mid-flow the user just gets a fresh prompt.

const pending = new Map();

function setPending(jid, type, data, ttlMs = 120000) {
  pending.set(jid, { type, data, expiresAt: Date.now() + ttlMs });
}

function getPending(jid) {
  const entry = pending.get(jid);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    pending.delete(jid);
    return null;
  }
  return entry;
}

function clearPending(jid) {
  pending.delete(jid);
}

module.exports = { setPending, getPending, clearPending };
