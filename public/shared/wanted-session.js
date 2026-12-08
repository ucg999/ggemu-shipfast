// This is only a request-coalescing hint. The server remains authoritative for
// login, elapsed-time budgets and duplicate submissions.
export function createWantedSessionGate(env = {}) {
  const pending = new Map(), memory = new Map();
  const now = env.now || (() => Date.now());
  const store = () => env.storage || globalThis.localStorage;
  const read = key => { try { return JSON.parse(store().getItem(key) || 'null') || memory.get(key); } catch { return memory.get(key); } };
  const save = (key, value) => { memory.set(key, value); try { store().setItem(key, JSON.stringify(value)); } catch {} };
  return async function ensure(identity) {
    if (!identity?.expectedMember) return false;
    const kind = identity.sessionType === 'online' ? 'online' : 'game';
    const key = 'ucg-wanted-start-v1:' + identity.expectedMember + ':' + kind;
    if (pending.has(key)) return pending.get(key);
    const work = async () => {
      const previous = read(key), time = now();
      if (previous && previous.at <= time && previous.until > time) return previous.ok === true;
      try {
        const response = await (env.fetch || globalThis.fetch)('/api/wanted', {
          method: 'POST', credentials: 'same-origin', keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...identity, action: 'session-start' }),
        });
        save(key, { at: time, until: time + (response.ok ? 300000 : response.status === 401 ? 600000 : 60000), ok: response.ok });
        return response.ok;
      } catch { save(key, { at: time, until: time + 60000, ok: false }); return false; }
    };
    const locks = env.locks || globalThis.navigator?.locks;
    const task = Promise.resolve().then(() => locks ? locks.request(key, work) : work()).finally(() => pending.delete(key));
    pending.set(key, task); return task;
  };
}
export const ensureWantedSession = createWantedSessionGate();
