import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

type Board = {
  id: string;
  title: string;
  columns: { id: string; title: string; cardIds: string[] }[];
  cards: Record<string, { id: string; title: string; details: string }>;
};

type Account = { username: string; password: string; headers: Record<string, string> };

// Every test gets its own account (with a seeded "My first board"), so tests
// never share data and need no cleanup. IDs are random, so look them up by title.
let counter = 0;
const createAccount = async (request: APIRequestContext, password = "e2e-password"): Promise<Account> => {
  const username = `e2e_${Date.now().toString(36)}_${process.pid}_${counter++}`;
  const response = await request.post("/api/auth/register", { data: { username, password } });
  expect(response.status()).toBe(201);
  const { token } = await response.json();
  return { username, password, headers: { Authorization: `Bearer ${token}` } };
};

const boards = async (page: Page, account: Account): Promise<{ id: string; title: string }[]> =>
  (await page.request.get("/api/boards", { headers: account.headers })).json();

const getBoard = async (page: Page, account: Account, title = "My first board"): Promise<Board> => {
  const summary = (await boards(page, account)).find((board) => board.title === title)!;
  return (await page.request.get(`/api/boards/${summary.id}`, { headers: account.headers })).json();
};

const cardId = (board: Board, title: string) =>
  Object.values(board.cards).find((card) => card.title === title)!.id;

const columnId = (board: Board, title: string) =>
  board.columns.find((column) => column.title === title)!.id;

const signInAs = async (page: Page, username: string, password: string) => {
  await page.goto("/");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
};

const signIn = async (page: Page): Promise<Account> => {
  const account = await createAccount(page.request);
  await signInAs(page, account.username, account.password);
  await expect(page.getByRole("button", { name: "Board: My first board" })).toBeVisible();
  return account;
};

const openBoardMenu = (page: Page) => page.getByRole("button", { name: /^Board:/ }).click();

const dragCardToColumn = async (page: Page, account: Account, title: string, columnTitle: string) => {
  const board = await getBoard(page, account);
  const id = cardId(board, title);
  const card = page.getByTestId(`card-${id}`);
  const targetColumn = page.getByTestId(`column-${columnId(board, columnTitle)}`);
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(columnBox.x + columnBox.width / 2, columnBox.y + 120, { steps: 12 });
  await page.mouse.up();

  await expect(targetColumn.getByTestId(`card-${id}`)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId(`column-${columnId(board, columnTitle)}`).getByTestId(`card-${id}`)).toBeVisible();
};

test.describe("accounts", () => {
  test("shows sign-in and rejects invalid credentials", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Kanban Studio" })).not.toBeVisible();

    await signInAs(page, "wrong", "credentials");
    await expect(page.getByText("Invalid username or password.", { exact: true })).toBeVisible();
  });

  test("the seeded demo account can sign in", async ({ page }) => {
    await signInAs(page, "user", "password");
    await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Account settings for user" })).toBeVisible();
  });

  test("registers a new account and lands on a starter board", async ({ page }) => {
    const username = `e2e_reg_${Date.now().toString(36)}`;
    await page.goto("/");
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password", { exact: true }).fill("a-good-password");
    await page.getByLabel("Confirm password").fill("a-good-password");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByRole("button", { name: "Board: My first board" })).toBeVisible();
    await expect(page.getByRole("button", { name: `Account settings for ${username}` })).toBeVisible();
    await expect(page.locator('[data-testid^="card-"]')).toHaveCount(8);
  });

  test("rejects a username that is already taken", async ({ page }) => {
    const account = await createAccount(page.request);
    await page.goto("/");
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.getByLabel("Username").fill(account.username.toUpperCase());
    await page.getByLabel("Password", { exact: true }).fill("a-good-password");
    await page.getByLabel("Confirm password").fill("a-good-password");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByText("That username is taken.", { exact: true })).toBeVisible();
  });

  test("signs out and protects the board", async ({ page }) => {
    await signIn(page);
    const token = await page.evaluate(() => JSON.parse(sessionStorage.getItem("pm-session")!).token);
    const headers = { Authorization: `Bearer ${token}` };
    expect((await page.request.get("/api/boards", { headers })).status()).toBe(200);

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    // Signing out ended the server session, not just the browser's copy.
    await expect.poll(async () => (await page.request.get("/api/boards", { headers })).status()).toBe(401);
  });

  test("an invalid stored session returns to sign-in", async ({ page }) => {
    await signIn(page);
    await page.evaluate(() =>
      sessionStorage.setItem("pm-session", JSON.stringify({ token: "revoked", username: "ghost" }))
    );
    await page.reload();

    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("stays signed in across a reload without hydration errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));

    await signIn(page);
    await page.reload();
    await expect(page.getByRole("button", { name: "Board: My first board" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in" })).not.toBeVisible();
    expect(errors).toEqual([]);
  });

  test("changes the password from account settings", async ({ page }) => {
    const account = await signIn(page);
    await page.getByRole("button", { name: `Account settings for ${account.username}` }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Current password").fill(account.password);
    await dialog.getByLabel("New password", { exact: true }).fill("brand-new-password");
    await dialog.getByLabel("Confirm new password").fill("brand-new-password");
    await dialog.getByRole("button", { name: "Change password" }).click();
    await expect(dialog.getByText("Password changed.", { exact: false })).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: "Sign out" }).click();
    await signInAs(page, account.username, account.password);
    await expect(page.getByText("Invalid username or password.", { exact: true })).toBeVisible();
    await signInAs(page, account.username, "brand-new-password");
    await expect(page.getByRole("button", { name: "Board: My first board" })).toBeVisible();
  });

  test("deletes the account and everything in it", async ({ page }) => {
    const account = await signIn(page);
    await page.getByRole("button", { name: `Account settings for ${account.username}` }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Password", { exact: true }).fill(account.password);
    page.once("dialog", (prompt) => prompt.accept());
    await dialog.getByRole("button", { name: "Delete account" }).click();

    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await signInAs(page, account.username, account.password);
    await expect(page.getByText("Invalid username or password.", { exact: true })).toBeVisible();
  });
});

test.describe("boards", () => {
  test("creates, switches, renames and deletes boards", async ({ page }) => {
    const account = await signIn(page);

    await openBoardMenu(page);
    await page.getByLabel("New board name").fill("Launch plan");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByRole("button", { name: "Board: Launch plan" })).toBeVisible();
    await expect(page.locator('[data-testid^="card-"]')).toHaveCount(0);

    await openBoardMenu(page);
    await page.getByRole("list", { name: "Your boards" }).getByRole("button", { name: "My first board" }).click();
    await expect(page.locator('[data-testid^="card-"]')).toHaveCount(8);

    await openBoardMenu(page);
    await page.getByRole("button", { name: "Rename board" }).click();
    await page.getByLabel("Board name", { exact: true }).fill("Roadmap");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Board: Roadmap" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "Board: Roadmap" })).toBeVisible();

    await openBoardMenu(page);
    page.once("dialog", (prompt) => prompt.accept());
    await page.getByRole("button", { name: "Delete board" }).click();
    await expect(page.getByRole("button", { name: "Board: Launch plan" })).toBeVisible();
    expect((await boards(page, account)).map((board) => board.title)).toEqual(["Launch plan"]);
  });

  test("a card added on one board does not appear on another", async ({ page }) => {
    const account = await signIn(page);
    await page.request.post("/api/boards", { data: { title: "Other" }, headers: account.headers });
    await page.reload();

    const firstColumn = page.locator('[data-testid^="column-"]').first();
    await firstColumn.getByRole("button", { name: /add a card/i }).click();
    await firstColumn.getByPlaceholder("Card title").fill("Only on first");
    await firstColumn.getByRole("button", { name: /add card/i }).click();
    await expect(firstColumn.getByText("Only on first")).toBeVisible();

    await openBoardMenu(page);
    await page.getByRole("list", { name: "Your boards" }).getByRole("button", { name: "Other" }).click();
    await expect(page.getByRole("button", { name: "Board: Other" })).toBeVisible();
    await expect(page.getByText("Only on first")).toHaveCount(0);
  });

  test("users only see their own boards", async ({ page }) => {
    const other = await createAccount(page.request);
    await page.request.patch(`/api/boards/${(await boards(page, other))[0].id}`, {
      data: { title: "Private plans" },
      headers: other.headers,
    });
    const otherBoard = await getBoard(page, other, "Private plans");

    const account = await signIn(page);
    await openBoardMenu(page);
    await expect(page.getByRole("list", { name: "Your boards" }).getByRole("button")).toHaveText(["My first board"]);
    expect((await page.request.get(`/api/boards/${otherBoard.id}`, { headers: account.headers })).status()).toBe(404);
  });
});

test.describe("cards", () => {
  test("loads the kanban board", async ({ page }) => {
    await signIn(page);
    await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
  });

  test("adds a card to a column", async ({ page }) => {
    await signIn(page);
    const firstColumn = page.locator('[data-testid^="column-"]').first();
    await firstColumn.getByRole("button", { name: /add a card/i }).click();
    await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
    await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
    await firstColumn.getByRole("button", { name: /add card/i }).click();
    await expect(firstColumn.getByText("Playwright card")).toBeVisible();

    await page.reload();
    await expect(page.locator('[data-testid^="column-"]').first().getByText("Playwright card")).toBeVisible();
  });

  test("moves a card between columns", async ({ page }) => {
    const account = await signIn(page);
    await dragCardToColumn(page, account, "Align roadmap themes", "Review");
  });

  test("accepts a card dragged into Discovery", async ({ page }) => {
    const account = await signIn(page);
    await dragCardToColumn(page, account, "Align roadmap themes", "Discovery");
  });

  test("deletes a card after reordering its column", async ({ page }) => {
    const account = await signIn(page);
    let board = await getBoard(page, account);
    const base = `/api/boards/${board.id}`;
    const review = columnId(board, "Review");
    const headers = account.headers;
    await page.request.post(`${base}/columns/${review}/cards`, { data: { title: "E2E a" }, headers });
    await page.request.post(`${base}/columns/${review}/cards`, { data: { title: "E2E b" }, headers });
    board = await getBoard(page, account);
    await page.request.post(`${base}/cards/${cardId(board, "E2E b")}/move`, {
      data: { column_id: review, position: 1 },
      headers,
    });
    await page.reload();

    const column = page.getByTestId(`column-${review}`);
    await column.getByRole("button", { name: "Delete QA micro-interactions", exact: true }).click();
    await expect(column.getByText("QA micro-interactions")).not.toBeVisible();
    await expect(page.getByText("Unable to delete the card.")).not.toBeVisible();
    await page.reload();
    await expect(page.getByTestId(`column-${review}`).getByTestId(/^card-/)).toHaveCount(2);
  });

  test("edits a card and persists it after reload", async ({ page }) => {
    const account = await signIn(page);
    const id = cardId(await getBoard(page, account), "Align roadmap themes");
    const card = page.getByTestId(`card-${id}`);
    await card.getByRole("button", { name: /edit align roadmap themes/i }).click();
    await card.getByLabel("Card title").fill("Persistent roadmap");
    await card.getByLabel("Card details").fill("Saved by the backend.");
    await card.getByRole("button", { name: "Save" }).click();
    await expect(card.getByText("Persistent roadmap")).toBeVisible();

    await page.reload();
    await expect(page.getByTestId(`card-${id}`).getByText("Persistent roadmap")).toBeVisible();
  });

  test("renames a column and persists it after reload", async ({ page }) => {
    const account = await signIn(page);
    const id = columnId(await getBoard(page, account), "Backlog");
    const title = page.getByTestId(`column-${id}`).getByLabel("Column title");
    await title.fill("Ideas");
    await title.press("Tab");
    await expect(title).toHaveValue("Ideas");

    await page.reload();
    await expect(page.getByTestId(`column-${id}`).getByLabel("Column title")).toHaveValue("Ideas");
  });

  test("a rejected rename keeps the board and restores the title", async ({ page }) => {
    const account = await signIn(page);
    const id = columnId(await getBoard(page, account), "Backlog");
    const title = page.getByTestId(`column-${id}`).getByLabel("Column title");
    await title.fill("");
    await title.press("Tab");

    await expect(page.getByText("Unable to rename the column.")).toBeVisible();
    await expect(title).toHaveValue("Backlog");
    await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
  });
});

test.describe("chat", () => {
  test("chat renders a response and refreshes board updates", async ({ page }) => {
    const account = await signIn(page);
    const board = await getBoard(page, account);
    let chatUrl = "";
    await page.route("**/api/boards/*/chat", async (route) => {
      chatUrl = new URL(route.request().url()).pathname;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          reply: "The board is ready.",
          actions: [{ type: "rename_column" }],
          board: { ...board, columns: board.columns.map((c, i) => (i === 0 ? { ...c, title: "From AI" } : c)) },
        }),
      });
    });

    await page.getByLabel("Ask the AI").fill("Summarize the board");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("The board is ready.", { exact: true })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "AI chat" })).toBeVisible();
    await expect(page.locator('[data-testid^="column-"]').first().getByLabel("Column title")).toHaveValue("From AI");
    expect(chatUrl).toBe(`/api/boards/${board.id}/chat`);
  });

  test("chat displays an API error", async ({ page }) => {
    await signIn(page);
    await page.route("**/api/boards/*/chat", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ detail: "OPENROUTER_API_KEY is not configured." }),
      });
    });

    await page.getByLabel("Ask the AI").fill("Hello");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("OPENROUTER_API_KEY is not configured.", { exact: true })).toBeVisible();
  });
});
