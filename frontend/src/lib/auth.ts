export const AUTH_SESSION_KEY = "pm-authenticated";

export const isAuthenticated = () =>
  typeof window !== "undefined" &&
  sessionStorage.getItem(AUTH_SESSION_KEY) === "true";

export const signIn = (username: string, password: string) =>
  username === "user" && password === "password";

export const createSession = () => {
  sessionStorage.setItem(AUTH_SESSION_KEY, "true");
};

export const clearSession = () => {
  sessionStorage.removeItem(AUTH_SESSION_KEY);
};
