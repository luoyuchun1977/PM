import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { KanbanBoard } from "@/components/KanbanBoard";
import { initialData } from "@/lib/kanban";
import * as boardApi from "@/lib/board-api";

vi.mock("@/lib/board-api", () => ({
  getBoard: vi.fn(async () => initialData),
  sendChatMessage: vi.fn(async () => ({ reply: "No changes.", actions: [], board: initialData })),
  renameColumn: vi.fn(async () => initialData),
  createCard: vi.fn(async (_boardId: string, _columnId: string, title: string, details: string) => ({
    ...initialData,
    columns: initialData.columns.map((column, index) =>
      index === 0
        ? { ...column, cardIds: [...column.cardIds, "test-card"] }
        : column
    ),
    cards: {
      ...initialData.cards,
      "test-card": { id: "test-card", title, details },
    },
  })),
  editCard: vi.fn(async () => initialData),
  deleteCard: vi.fn(async () => ({
    ...initialData,
    columns: initialData.columns.map((column) => ({
      ...column,
      cardIds: column.cardIds.filter((id) => id !== "test-card"),
    })),
    cards: Object.fromEntries(
      Object.entries(initialData.cards).filter(([id]) => id !== "test-card")
    ),
  })),
  moveCardApi: vi.fn(async () => initialData),
}));

const getFirstColumn = async () =>
  (await screen.findAllByTestId(/column-/i))[0];

describe("KanbanBoard", () => {
  it("renders five columns", async () => {
    render(<KanbanBoard boardId="board-1" />);
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
  });

  it("renames a column", async () => {
    render(<KanbanBoard boardId="board-1" />);
    const column = await getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");
  });

  it("adds and removes a card", async () => {
    render(<KanbanBoard boardId="board-1" />);
    const column = await getFirstColumn();
    const addButton = within(column).getByRole("button", {
      name: /add a card/i,
    });
    await userEvent.click(addButton);

    const titleInput = within(column).getByPlaceholderText(/card title/i);
    await userEvent.type(titleInput, "New card");
    const detailsInput = within(column).getByPlaceholderText(/details/i);
    await userEvent.type(detailsInput, "Notes");

    await userEvent.click(within(column).getByRole("button", { name: /add card/i }));

    expect(within(column).getByText("New card")).toBeInTheDocument();

    const deleteButton = within(column).getByRole("button", {
      name: /delete new card/i,
    });
    await userEvent.click(deleteButton);

    expect(within(column).queryByText("New card")).not.toBeInTheDocument();
  });

  it("edits a card", async () => {
    render(<KanbanBoard boardId="board-1" />);
    const card = await screen.findByTestId("card-card-1");
    await userEvent.click(within(card).getByRole("button", { name: /edit align roadmap themes/i }));
    const titleInput = within(card).getByLabelText("Card title");
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "Updated roadmap");
    await userEvent.click(within(card).getByRole("button", { name: "Save" }));
    expect(boardApi.editCard).toHaveBeenCalledWith(
      "board-1",
      "card-1",
      "Updated roadmap",
      "Draft quarterly themes with impact statements and metrics."
    );
    expect(within(card).getByText("Align roadmap themes")).toBeInTheDocument();
  });

  it("keeps the board and reloads it when a change fails", async () => {
    vi.mocked(boardApi.renameColumn).mockRejectedValueOnce(new Error("422"));
    render(<KanbanBoard boardId="board-1" />);
    const column = await getFirstColumn();
    await userEvent.clear(within(column).getByLabelText("Column title"));
    await userEvent.tab();

    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to rename the column.");
    expect(await within(column).findByDisplayValue("Backlog")).toBeInTheDocument();
    expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
  });
});
