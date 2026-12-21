import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatSidebar } from "@/components/ChatSidebar";
import { initialData } from "@/lib/kanban";
import * as boardApi from "@/lib/board-api";

vi.mock("@/lib/board-api", () => ({
  sendChatMessage: vi.fn(async () => ({
    reply: "I updated the board.",
    actions: [{ type: "create_card" }],
    board: initialData,
  })),
}));

describe("ChatSidebar", () => {
  it("sends a message and renders the assistant reply", async () => {
    const onBoardUpdate = vi.fn();
    render(<ChatSidebar boardId="board-1" onBoardUpdate={onBoardUpdate} />);

    await userEvent.type(screen.getByLabelText("Ask the AI"), "Add a card");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("I updated the board.")).toBeInTheDocument();
    expect(onBoardUpdate).toHaveBeenCalledWith(initialData);
    expect(boardApi.sendChatMessage).toHaveBeenCalledWith("board-1", "Add a card", [
      { role: "assistant", content: "Ask me to create, edit, move, or organize board cards." },
    ]);
  });
});
