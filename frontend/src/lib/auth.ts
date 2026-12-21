// The signed-in session (server token + username), kept in sessionStorage and
// exposed as an external store for useSyncExternalStore.
export type Session = { token: string; username: string };

export const SESSION_KEY = "pm-session";

const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// getSession must return the same object while the stored value is unchanged.
let cachedRaw: string | null = null;
let cachedSession: Session | null = null;

export const getSession = (): Session | null => {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      cachedSession = raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      cachedSession = null;
    }
  }
  return cachedSession;
};

export const saveSession = (session: Session) => {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  notify();
};

export const clearSession = () => {
  sessionStorage.removeItem(SESSION_KEY);
  notify();
};
