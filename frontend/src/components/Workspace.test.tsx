import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Workspace } from "@/components/Workspace";
import { getSession, saveSession } from "@/lib/auth";
import { initialData } from "@/lib/kanban";
import * as api from "@/lib/board-api";

vi.mock("@/lib/board-api", () => ({
  listBoards: vi.fn(),
  createBoard: vi.fn(),
  renameBoard: vi.fn(),
  deleteBoard: vi.fn(),
  logout: vi.fn(async () => undefined),
  getBoard: vi.fn(async (boardId: string) => ({ ...initialData, id: boardId })),
  sendChatMessage: vi.fn(),
  changePassword: vi.fn(),
  deleteAccount: vi.fn(),
}));

const session = { token: "tok", username: "ann" };
const boards = [
  { id: "b1", title: "Roadmap", createdAt: "", cardCount: 8 },
  { id: "b2", title: "Launch", createdAt: "", cardCount: 0 },
];

const openMenu = async () => {
  await userEvent.click(await screen.findByRole("button", { name: /^Board:/ }));
};

describe("Workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    saveSession(session);
    vi.mocked(api.listBoards).mockResolvedValue(boards);
  });

  it("opens the first board and shows the user", async () => {
    render(<Workspace session={session} />);

    expect(await screen.findByRole("button", { name: "Board: Roadmap" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Account settings for ann" })).toBeInTheDocument();
    expect(await screen.findAllByTestId(/^column-/)).toHaveLength(5);
    expect(api.getBoard).toHaveBeenCalledWith("b1");
  });

  it("reopens the board the user last selected", async () => {
    localStorage.setItem("pm-active-board:ann", "b2");
    render(<Workspace session={session} />);

    expect(await screen.findByRole("button", { name: "Board: Launch" })).toBeInTheDocument();
  });

  it("switches boards from the menu", async () => {
    render(<Workspace session={session} />);
    await openMenu();

    await userEvent.click(within(screen.getByRole("list", { name: "Your boards" })).getByRole("button", { name: "Launch" }));

    expect(screen.getByRole("button", { name: "Board: Launch" })).toBeInTheDocument();
    expect(api.getBoard).toHaveBeenLastCalledWith("b2");
    expect(localStorage.getItem("pm-active-board:ann")).toBe("b2");
  });

  it("creates a board and opens it", async () => {
    vi.mocked(api.createBoard).mockResolvedValue({ ...initialData, id: "b3", title: "Ideas" });
    render(<Workspace session={session} />);
    await openMenu();

    await userEvent.type(screen.getByLabelText("New board name"), "Ideas");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(api.createBoard).toHaveBeenCalledWith("Ideas");
    expect(await screen.findByRole("button", { name: "Board: Ideas" })).toBeInTheDocument();
  });

  it("renames the current board", async () => {
    vi.mocked(api.renameBoard).mockResolvedValue({ ...initialData, id: "b1", title: "Q3 roadmap" });
    render(<Workspace session={session} />);
    await openMenu();

    await userEvent.click(screen.getByRole("button", { name: "Rename board" }));
    const input = screen.getByLabelText("Board name");
    await userEvent.clear(input);
    await userEvent.type(input, "Q3 roadmap");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(api.renameBoard).toHaveBeenCalledWith("b1", "Q3 roadmap");
    expect(await screen.findByRole("button", { name: "Board: Q3 roadmap" })).toBeInTheDocument();
  });

  it("deletes the current board after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(api.deleteBoard).mockResolvedValue(undefined);
    render(<Workspace session={session} />);
    await openMenu();

    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));

    expect(api.deleteBoard).toHaveBeenCalledWith("b1");
    expect(await screen.findByRole("button", { name: "Board: Launch" })).toBeInTheDocument();
  });

  it("keeps the board when deletion is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<Workspace session={session} />);
    await openMenu();

    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));

    expect(api.deleteBoard).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Board: Roadmap" })).toBeInTheDocument();
  });

  it("closes the menu with Escape", async () => {
    render(<Workspace session={session} />);
    await openMenu();
    expect(screen.getByRole("list", { name: "Your boards" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("list", { name: "Your boards" })).not.toBeInTheDocument();
  });

  it("offers to create a first board when there are none", async () => {
    vi.mocked(api.listBoards).mockResolvedValue([]);
    vi.mocked(api.createBoard).mockResolvedValue({ ...initialData, id: "b9", title: "Fresh" });
    render(<Workspace session={session} />);

    await userEvent.type(await screen.findByLabelText("Board name"), "Fresh");
    await userEvent.click(screen.getByRole("button", { name: "Create board" }));

    expect(api.createBoard).toHaveBeenCalledWith("Fresh");
    expect(await screen.findByRole("button", { name: "Board: Fresh" })).toBeInTheDocument();
  });

  it("shows an error when boards cannot be loaded", async () => {
    vi.mocked(api.listBoards).mockRejectedValue(new Error("Unable to load your boards."));
    render(<Workspace session={session} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load your boards.");
  });

  it("signs out", async () => {
    render(<Workspace session={session} />);

    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));

    expect(api.logout).toHaveBeenCalled();
    expect(getSession()).toBeNull();
  });

  it("opens and closes account settings", async () => {
    render(<Workspace session={session} />);

    await userEvent.click(await screen.findByRole("button", { name: "Account settings for ann" }));
    expect(screen.getByRole("dialog", { name: "ann" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
