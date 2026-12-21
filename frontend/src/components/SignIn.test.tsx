import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SignIn } from "@/components/SignIn";
import { clearSession, getSession } from "@/lib/auth";
import * as api from "@/lib/board-api";

vi.mock("@/lib/board-api", () => ({
  login: vi.fn(),
  register: vi.fn(),
}));

const fill = async (label: string, value: string) => userEvent.type(screen.getByLabelText(label), value);

describe("SignIn", () => {
  beforeEach(() => {
    clearSession();
    vi.mocked(api.login).mockReset();
    vi.mocked(api.register).mockReset();
  });

  it("signs in and stores the session", async () => {
    vi.mocked(api.login).mockResolvedValue({ token: "tok", user: { id: "1", username: "ann" } });
    render(<SignIn />);

    await fill("Username", "ann");
    await fill("Password", "password1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(api.login).toHaveBeenCalledWith("ann", "password1");
    expect(getSession()).toEqual({ token: "tok", username: "ann" });
  });

  it("shows the server error when sign-in fails", async () => {
    vi.mocked(api.login).mockRejectedValue(new Error("Invalid username or password."));
    render(<SignIn />);

    await fill("Username", "ann");
    await fill("Password", "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid username or password.");
    expect(getSession()).toBeNull();
  });

  it("registers a new account", async () => {
    vi.mocked(api.register).mockResolvedValue({ token: "new", user: { id: "2", username: "bob" } });
    render(<SignIn />);

    await userEvent.click(screen.getByRole("button", { name: "Create an account" }));
    expect(screen.getByRole("heading", { name: "Create account" })).toBeInTheDocument();
    await fill("Username", "bob");
    await fill("Password", "long-password");
    await fill("Confirm password", "long-password");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(api.register).toHaveBeenCalledWith("bob", "long-password");
    expect(getSession()).toEqual({ token: "new", username: "bob" });
  });

  it("does not register when the passwords differ", async () => {
    render(<SignIn />);

    await userEvent.click(screen.getByRole("button", { name: "Create an account" }));
    await fill("Username", "bob");
    await fill("Password", "long-password");
    await fill("Confirm password", "other-password");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Passwords do not match.");
    expect(api.register).not.toHaveBeenCalled();
  });

  it("switches back to sign in", async () => {
    render(<SignIn />);

    await userEvent.click(screen.getByRole("button", { name: "Create an account" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign in instead" }));

    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
  });
});
