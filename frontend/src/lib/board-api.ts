import type { BoardData } from "@/lib/kanban";

const baseUrl = "";

export const getBoard = async (): Promise<BoardData> => {
  const response = await fetch(`${baseUrl}/api/users/user/board`);
  if (!response.ok) throw new Error("Unable to load the board.");
  return response.json();
};

export const renameColumn = async (
  columnId: string,
  title: string
): Promise<BoardData> => {
  const response = await fetch(
    `${baseUrl}/api/users/user/columns/${columnId}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }
  );
  if (!response.ok) throw new Error("Unable to rename the column.");
  return response.json();
};

export const createCard = async (
  columnId: string,
  title: string,
  details: string
): Promise<BoardData> => {
  const response = await fetch(
    `${baseUrl}/api/users/user/columns/${columnId}/cards`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, details }),
    }
  );
  if (!response.ok) throw new Error("Unable to create the card.");
  return response.json();
};

export const editCard = async (
  cardId: string,
  title: string,
  details: string
): Promise<BoardData> => {
  const response = await fetch(`${baseUrl}/api/users/user/cards/${cardId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, details }),
  });
  if (!response.ok) throw new Error("Unable to edit the card.");
  return response.json();
};

export const deleteCard = async (cardId: string): Promise<BoardData> => {
  const response = await fetch(`${baseUrl}/api/users/user/cards/${cardId}`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error("Unable to delete the card.");
  return response.json();
};

export const moveCardApi = async (
  cardId: string,
  columnId: string,
  position: number
): Promise<BoardData> => {
  const response = await fetch(
    `${baseUrl}/api/users/user/cards/${cardId}/move`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ column_id: columnId, position }),
    }
  );
  if (!response.ok) throw new Error("Unable to move the card.");
  return response.json();
};

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatResponse = {
  reply: string;
  actions: unknown[];
  board: BoardData;
};

export const sendChatMessage = async (
  question: string,
  history: ChatMessage[]
): Promise<ChatResponse> => {
  const response = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, history }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.detail || "Unable to reach the AI.");
  }
  return response.json();
};
