import { expect, test } from "@playwright/test";

const signIn = async (page: import("@playwright/test").Page) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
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

test("loads the kanban board", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

test("adds a card to a column", async ({ page }) => {
  await signIn(page);
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  const existingBoard = await (await page.request.get("/api/users/user/board")).json();
  for (const [cardId, card] of Object.entries(existingBoard.cards) as [string, { title: string }][]) {
    if (card.title === "Playwright card") {
      await page.request.delete(`/api/users/user/cards/${cardId}`);
    }
  }
  await page.reload();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
  await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await expect(firstColumn.getByText("Playwright card").first()).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-testid^="column-"]').first().getByText("Playwright card").first()).toBeVisible();
  const finalBoard = await (await page.request.get("/api/users/user/board")).json();
  for (const [cardId, card] of Object.entries(finalBoard.cards) as [string, { title: string }][]) {
    if (card.title === "Playwright card") {
      await page.request.delete(`/api/users/user/cards/${cardId}`);
    }
  }
});

test("moves a card between columns", async ({ page }) => {
  await signIn(page);
  const card = page.getByTestId("card-card-1");
  const targetColumn = page.getByTestId("column-col-review");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  await page.mouse.up();
  await expect(targetColumn.getByTestId("card-card-1")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("column-col-review").getByTestId("card-card-1")).toBeVisible();
  await page.request.post("/api/users/user/cards/card-1/move", {
    data: { column_id: "col-backlog", position: 0 },
  });
  await page.reload();
});

test("accepts a card dragged into Discovery", async ({ page }) => {
  await signIn(page);
  await page.request.post("/api/users/user/cards/card-1/move", {
    data: { column_id: "col-backlog", position: 0 },
  });
  await page.reload();

  const card = page.getByTestId("card-card-1");
  const targetColumn = page.getByTestId("column-col-discovery");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve Discovery drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  await page.mouse.up();

  await expect(targetColumn.getByTestId("card-card-1")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("column-col-discovery").getByTestId("card-card-1")).toBeVisible();

  await page.request.post("/api/users/user/cards/card-1/move", {
    data: { column_id: "col-backlog", position: 0 },
  });
});

test("edits a card and persists it after reload", async ({ page }) => {
  await signIn(page);
  const card = page.getByTestId("card-card-1");
  await card.getByRole("button", { name: /edit align roadmap themes/i }).click();
  await card.getByLabel("Card title").fill("Persistent roadmap");
  await card.getByLabel("Card details").fill("Saved by the backend.");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText("Persistent roadmap")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("card-card-1").getByText("Persistent roadmap")).toBeVisible();

  await page.getByTestId("card-card-1").getByRole("button", { name: /edit persistent roadmap/i }).click();
  await page.getByTestId("card-card-1").getByLabel("Card title").fill("Align roadmap themes");
  await page.getByTestId("card-card-1").getByLabel("Card details").fill("Draft quarterly themes with impact statements and metrics.");
  await page.getByTestId("card-card-1").getByRole("button", { name: "Save" }).click();
});

test("renames a column and persists it after reload", async ({ page }) => {
  await signIn(page);
  const firstColumn = page.getByTestId("column-col-backlog");
  const title = firstColumn.getByLabel("Column title");
  await title.fill("Ideas");
  await title.press("Tab");
  await expect(title).toHaveValue("Ideas");

  await page.reload();
  await expect(page.getByTestId("column-col-backlog").getByLabel("Column title")).toHaveValue("Ideas");

  const restoredTitle = page.getByTestId("column-col-backlog").getByLabel("Column title");
  await restoredTitle.fill("Backlog");
  await restoredTitle.press("Tab");
});

test("chat renders a response and refreshes board updates", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/ai/chat", async (route) => {
    const board = await (await page.request.get("/api/users/user/board")).json();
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
