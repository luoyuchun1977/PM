export const AUTH_SESSION_KEY = "pm-authenticated";

const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const isAuthenticated = () =>
  sessionStorage.getItem(AUTH_SESSION_KEY) === "true";

export const signIn = (username: string, password: string) =>
  username === "user" && password === "password";

export const createSession = () => {
  sessionStorage.setItem(AUTH_SESSION_KEY, "true");
  notify();
};

export const clearSession = () => {
  sessionStorage.removeItem(AUTH_SESSION_KEY);
  notify();
};
