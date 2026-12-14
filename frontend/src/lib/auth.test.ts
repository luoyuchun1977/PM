import {
  AUTH_SESSION_KEY,
  clearSession,
  createSession,
  isAuthenticated,
  signIn,
  subscribe,
} from "@/lib/auth";

describe("auth", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("accepts the MVP credentials", () => {
    expect(signIn("user", "password")).toBe(true);
    expect(signIn("other", "password")).toBe(false);
  });

  it("creates and clears a session", () => {
    createSession();
    expect(sessionStorage.getItem(AUTH_SESSION_KEY)).toBe("true");
    expect(isAuthenticated()).toBe(true);

    clearSession();
    expect(isAuthenticated()).toBe(false);
  });

  it("notifies subscribers when the session changes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    createSession();
    clearSession();
    unsubscribe();
    createSession();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
