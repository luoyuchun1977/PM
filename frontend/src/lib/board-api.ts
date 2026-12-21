// The only module that talks to the backend.
import type { BoardData } from "@/lib/kanban";
import { clearSession, getSession } from "@/lib/auth";

export type User = { id: string; username: string };
export type AuthResponse = { token: string; user: User };
export type BoardSummary = { id: string; title: string; createdAt: string; cardCount: number };

type Method = "GET" | "POST" | "PATCH" | "DELETE";

// Sends the session token, signs out on 401, and throws the server's message
// (or the fallback) on failure.
const request = async <T>(method: Method, path: string, fallback: string, body?: unknown): Promise<T> => {
  const session = getSession();
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (session) headers.Authorization = `Bearer ${session.token}`;

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401 && session) clearSession();
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(typeof payload?.detail === "string" ? payload.detail : fallback);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};

// Accounts

export const login = (username: string, password: string) =>
  request<AuthResponse>("POST", "/api/auth/login", "Unable to sign in.", { username, password });

export const register = (username: string, password: string) =>
  request<AuthResponse>(
    "POST",
    "/api/auth/register",
    "Usernames are 3-32 letters, numbers, dots, dashes or underscores. Passwords need at least 8 characters.",
    { username, password }
  );

export const logout = () => request<void>("POST", "/api/auth/logout", "Unable to sign out.");

export const changePassword = (currentPassword: string, newPassword: string) =>
  request<void>("POST", "/api/auth/password", "Unable to change the password.", {
    current_password: currentPassword,
    new_password: newPassword,
  });

export const deleteAccount = (password: string) =>
  request<void>("DELETE", "/api/auth/me", "Unable to delete the account.", { password });

// Boards

export const listBoards = () => request<BoardSummary[]>("GET", "/api/boards", "Unable to load your boards.");

export const createBoard = (title: string) =>
  request<BoardData>("POST", "/api/boards", "Unable to create the board.", { title });

export const renameBoard = (boardId: string, title: string) =>
  request<BoardData>("PATCH", `/api/boards/${boardId}`, "Unable to rename the board.", { title });

export const deleteBoard = (boardId: string) =>
  request<void>("DELETE", `/api/boards/${boardId}`, "Unable to delete the board.");

export const getBoard = (boardId: string) =>
  request<BoardData>("GET", `/api/boards/${boardId}`, "Unable to load the board.");

export const renameColumn = (boardId: string, columnId: string, title: string) =>
  request<BoardData>("PATCH", `/api/boards/${boardId}/columns/${columnId}`, "Unable to rename the column.", {
    title,
  });

export const createCard = (boardId: string, columnId: string, title: string, details: string) =>
  request<BoardData>("POST", `/api/boards/${boardId}/columns/${columnId}/cards`, "Unable to create the card.", {
    title,
    details,
  });

export const editCard = (boardId: string, cardId: string, title: string, details: string) =>
  request<BoardData>("PATCH", `/api/boards/${boardId}/cards/${cardId}`, "Unable to edit the card.", {
    title,
    details,
  });

export const deleteCard = (boardId: string, cardId: string) =>
  request<BoardData>("DELETE", `/api/boards/${boardId}/cards/${cardId}`, "Unable to delete the card.");

export const moveCardApi = (boardId: string, cardId: string, columnId: string, position: number) =>
  request<BoardData>("POST", `/api/boards/${boardId}/cards/${cardId}/move`, "Unable to move the card.", {
    column_id: columnId,
    position,
  });

// AI chat

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatResponse = {
  reply: string;
  actions: unknown[];
  board: BoardData;
};

export const sendChatMessage = (boardId: string, question: string, history: ChatMessage[]) =>
  request<ChatResponse>("POST", `/api/boards/${boardId}/chat`, "Unable to reach the AI.", { question, history });
