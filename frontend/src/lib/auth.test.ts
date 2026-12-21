import { SESSION_KEY, clearSession, getSession, saveSession, subscribe } from "@/lib/auth";

describe("auth session store", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("saves, reads and clears the session", () => {
    expect(getSession()).toBeNull();

    saveSession({ token: "t1", username: "ann" });
    expect(JSON.parse(sessionStorage.getItem(SESSION_KEY)!)).toEqual({ token: "t1", username: "ann" });
    expect(getSession()).toEqual({ token: "t1", username: "ann" });

    clearSession();
    expect(getSession()).toBeNull();
  });

  it("returns the same object while the stored value is unchanged", () => {
    saveSession({ token: "t1", username: "ann" });
    expect(getSession()).toBe(getSession());
  });

  it("treats a corrupt stored value as signed out", () => {
    sessionStorage.setItem(SESSION_KEY, "{not json");
    expect(getSession()).toBeNull();
  });

  it("notifies subscribers when the session changes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    saveSession({ token: "t1", username: "ann" });
    clearSession();
    unsubscribe();
    saveSession({ token: "t2", username: "ann" });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
