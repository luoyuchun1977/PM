import { clearSession, getSession, saveSession } from "@/lib/auth";
import * as api from "@/lib/board-api";

const fetchMock = vi.fn();

const respond = (status: number, body?: unknown) =>
  fetchMock.mockResolvedValueOnce(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  );

describe("board-api", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    clearSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the session token and JSON body", async () => {
    saveSession({ token: "abc", username: "ann" });
    respond(200, { id: "b1" });

    await api.renameBoard("b1", "Roadmap");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/boards/b1");
    expect(init.method).toBe("PATCH");
    expect(init.headers).toEqual({ Authorization: "Bearer abc", "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({ title: "Roadmap" });
  });

  it("sends no auth header or body when there is no session or payload", async () => {
    respond(200, []);

    await api.listBoards();

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers).toEqual({});
    expect(init.body).toBeUndefined();
  });

  it("uses the server's message on failure", async () => {
    respond(401, { detail: "Invalid username or password." });

    await expect(api.login("ann", "bad")).rejects.toThrow("Invalid username or password.");
  });

  it("falls back to its own message when the detail is not a string", async () => {
    respond(422, { detail: [{ msg: "bad" }] });

    await expect(api.register("a", "b")).rejects.toThrow(/Passwords need at least 8 characters/);
  });

  it("clears the session when the server rejects the token", async () => {
    saveSession({ token: "expired", username: "ann" });
    respond(401, { detail: "Session expired. Sign in again." });

    await expect(api.listBoards()).rejects.toThrow("Session expired. Sign in again.");
    expect(getSession()).toBeNull();
  });

  it("returns undefined for 204 responses", async () => {
    saveSession({ token: "abc", username: "ann" });
    respond(204);

    await expect(api.deleteBoard("b1")).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
  });

  it("maps every board operation to its route", async () => {
    saveSession({ token: "abc", username: "ann" });
    const calls: [() => Promise<unknown>, string, string, unknown][] = [
      [() => api.getBoard("b"), "GET", "/api/boards/b", undefined],
      [() => api.createBoard("New"), "POST", "/api/boards", { title: "New" }],
      [() => api.renameColumn("b", "c", "T"), "PATCH", "/api/boards/b/columns/c", { title: "T" }],
      [() => api.createCard("b", "c", "T", "D"), "POST", "/api/boards/b/columns/c/cards", { title: "T", details: "D" }],
      [() => api.editCard("b", "k", "T", "D"), "PATCH", "/api/boards/b/cards/k", { title: "T", details: "D" }],
      [() => api.deleteCard("b", "k"), "DELETE", "/api/boards/b/cards/k", undefined],
      [() => api.moveCardApi("b", "k", "c", 2), "POST", "/api/boards/b/cards/k/move", { column_id: "c", position: 2 }],
      [() => api.sendChatMessage("b", "Hi", []), "POST", "/api/boards/b/chat", { question: "Hi", history: [] }],
      [() => api.logout(), "POST", "/api/auth/logout", undefined],
      [() => api.changePassword("old", "newer"), "POST", "/api/auth/password", { current_password: "old", new_password: "newer" }],
      [() => api.deleteAccount("pw"), "DELETE", "/api/auth/me", { password: "pw" }],
    ];
    for (const [call, method, url, body] of calls) {
      fetchMock.mockReset();
      respond(200, {});
      await call();
      const [actualUrl, init] = fetchMock.mock.calls[0];
      expect([actualUrl, init.method]).toEqual([url, method]);
      expect(init.body === undefined ? undefined : JSON.parse(init.body)).toEqual(body);
    }
  });
});
