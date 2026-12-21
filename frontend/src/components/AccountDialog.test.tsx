import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccountDialog } from "@/components/AccountDialog";
import { getSession, saveSession } from "@/lib/auth";
import * as api from "@/lib/board-api";

vi.mock("@/lib/board-api", () => ({
  changePassword: vi.fn(),
  deleteAccount: vi.fn(),
}));

const fill = async (label: string, value: string) => userEvent.type(screen.getByLabelText(label), value);

describe("AccountDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveSession({ token: "tok", username: "ann" });
  });

  it("changes the password", async () => {
    vi.mocked(api.changePassword).mockResolvedValue(undefined);
    render(<AccountDialog username="ann" onClose={vi.fn()} />);

    await fill("Current password", "old-password");
    await fill("New password", "new-password");
    await fill("Confirm new password", "new-password");
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(api.changePassword).toHaveBeenCalledWith("old-password", "new-password");
    expect(await screen.findByRole("status")).toHaveTextContent("Password changed.");
    expect(screen.getByLabelText("Current password")).toHaveValue("");
  });

  it("rejects mismatched new passwords without calling the server", async () => {
    render(<AccountDialog username="ann" onClose={vi.fn()} />);

    await fill("Current password", "old-password");
    await fill("New password", "new-password");
    await fill("Confirm new password", "typo-password");
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(screen.getByRole("status")).toHaveTextContent("New passwords do not match.");
    expect(api.changePassword).not.toHaveBeenCalled();
  });

  it("shows the server error for a wrong current password", async () => {
    vi.mocked(api.changePassword).mockRejectedValue(new Error("Current password is incorrect."));
    render(<AccountDialog username="ann" onClose={vi.fn()} />);

    await fill("Current password", "wrong-password");
    await fill("New password", "new-password");
    await fill("Confirm new password", "new-password");
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Current password is incorrect.");
  });

  it("deletes the account after confirmation and signs out", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(api.deleteAccount).mockResolvedValue(undefined);
    render(<AccountDialog username="ann" onClose={vi.fn()} />);

    await fill("Password", "my-password");
    await userEvent.click(screen.getByRole("button", { name: "Delete account" }));

    expect(api.deleteAccount).toHaveBeenCalledWith("my-password");
    expect(getSession()).toBeNull();
  });

  it("shows an error when deletion fails", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(api.deleteAccount).mockRejectedValue(new Error("Password is incorrect."));
    render(<AccountDialog username="ann" onClose={vi.fn()} />);

    await fill("Password", "bad");
    await userEvent.click(screen.getByRole("button", { name: "Delete account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Password is incorrect.");
    expect(getSession()).not.toBeNull();
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    render(<AccountDialog username="ann" onClose={onClose} />);

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalled();
  });
});
