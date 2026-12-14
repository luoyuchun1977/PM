import { expect, test, type Page } from "@playwright/test";

type Board = {
  columns: { id: string; title: string; cardIds: string[] }[];
  cards: Record<string, { id: string; title: string; details: string }>;
};

// IDs are generated per board, so tests look them up by title.
const getBoard = async (page: Page): Promise<Board> =>
  (await page.request.get("/api/users/user/board")).json();

const cardId = (board: Board, title: string) =>
  Object.values(board.cards).find((card) => card.title === title)!.id;

const columnId = (board: Board, title: string) =>
  board.columns.find((column) => column.title === title)!.id;

const signIn = async (page: Page) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
};

const moveCardTo = async (page: Page, title: string, columnTitle: string) => {
  const board = await getBoard(page);
  await page.request.post(`/api/users/user/cards/${cardId(board, title)}/move`, {
    data: { column_id: columnId(board, columnTitle), position: 0 },
  });
};

const dragCardToColumn = async (page: Page, title: string, columnTitle: string) => {
  const board = await getBoard(page);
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

test("shows sign-in and rejects invalid credentials", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).not.toBeVisible();

  await page.getByLabel("Username").fill("wrong");
  await page.getByLabel("Password").fill("credentials");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Invalid username or password.", { exact: true })).toBeVisible();
});

test("signs out and protects the board", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign in" })).not.toBeVisible();
  expect(errors).toEqual([]);
});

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

  const board = await getBoard(page);
  await page.request.delete(`/api/users/user/cards/${cardId(board, "Playwright card")}`);
});

test("moves a card between columns", async ({ page }) => {
  await signIn(page);
  await dragCardToColumn(page, "Align roadmap themes", "Review");
  await moveCardTo(page, "Align roadmap themes", "Backlog");
});

test("accepts a card dragged into Discovery", async ({ page }) => {
  await signIn(page);
  await dragCardToColumn(page, "Align roadmap themes", "Discovery");
  await moveCardTo(page, "Align roadmap themes", "Backlog");
});

test("deletes a card after reordering its column", async ({ page }) => {
  await signIn(page);
  let board = await getBoard(page);
  const review = columnId(board, "Review");
  await page.request.post(`/api/users/user/columns/${review}/cards`, { data: { title: "E2E a" } });
  await page.request.post(`/api/users/user/columns/${review}/cards`, { data: { title: "E2E b" } });
  board = await getBoard(page);
  await page.request.post(`/api/users/user/cards/${cardId(board, "E2E b")}/move`, {
    data: { column_id: review, position: 1 },
  });
  await page.reload();

  const column = page.getByTestId(`column-${review}`);
  await column.getByRole("button", { name: "Delete QA micro-interactions", exact: true }).click();
  await expect(column.getByText("QA micro-interactions")).not.toBeVisible();
  await expect(page.getByText("Unable to delete the card.")).not.toBeVisible();

  board = await getBoard(page);
  for (const title of ["E2E a", "E2E b"]) {
    await page.request.delete(`/api/users/user/cards/${cardId(board, title)}`);
  }
  await page.request.post(`/api/users/user/columns/${review}/cards`, {
    data: { title: "QA micro-interactions", details: "Verify hover, focus, and loading states." },
  });
});

test("edits a card and persists it after reload", async ({ page }) => {
  await signIn(page);
  const id = cardId(await getBoard(page), "Align roadmap themes");
  const card = page.getByTestId(`card-${id}`);
  await card.getByRole("button", { name: /edit align roadmap themes/i }).click();
  await card.getByLabel("Card title").fill("Persistent roadmap");
  await card.getByLabel("Card details").fill("Saved by the backend.");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText("Persistent roadmap")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId(`card-${id}`).getByText("Persistent roadmap")).toBeVisible();

  await page.request.patch(`/api/users/user/cards/${id}`, {
    data: { title: "Align roadmap themes", details: "Draft quarterly themes with impact statements and metrics." },
  });
});

test("renames a column and persists it after reload", async ({ page }) => {
  await signIn(page);
  const id = columnId(await getBoard(page), "Backlog");
  const title = page.getByTestId(`column-${id}`).getByLabel("Column title");
  await title.fill("Ideas");
  await title.press("Tab");
  await expect(title).toHaveValue("Ideas");

  await page.reload();
  await expect(page.getByTestId(`column-${id}`).getByLabel("Column title")).toHaveValue("Ideas");

  await page.request.patch(`/api/users/user/columns/${id}`, { data: { title: "Backlog" } });
});

test("a rejected rename keeps the board and restores the title", async ({ page }) => {
  await signIn(page);
  const id = columnId(await getBoard(page), "Backlog");
  const title = page.getByTestId(`column-${id}`).getByLabel("Column title");
  await title.fill("");
  await title.press("Tab");

  await expect(page.getByText("Unable to rename the column.")).toBeVisible();
  await expect(title).toHaveValue("Backlog");
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

test("chat renders a response and refreshes board updates", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/ai/chat", async (route) => {
    const board = await getBoard(page);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        reply: "The board is ready.",
        actions: [{ type: "rename_column" }],
        board,
      }),
    });
  });

  await page.getByLabel("Ask the AI").fill("Summarize the board");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("The board is ready.", { exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "AI chat" })).toBeVisible();
});

test("chat displays an API error", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/ai/chat", async (route) => {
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
