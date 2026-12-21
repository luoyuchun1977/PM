"use client";

import { useState, type FormEvent } from "react";
import {
  sendChatMessage,
  type ChatMessage,
} from "@/lib/board-api";
import type { BoardData } from "@/lib/kanban";
import { SendIcon } from "@/components/icons";

type ChatSidebarProps = {
  boardId: string;
  onBoardUpdate: (board: BoardData) => void;
};

export const ChatSidebar = ({ boardId, onBoardUpdate }: ChatSidebarProps) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: "Ask me to create, edit, move, or organize board cards.",
    },
  ]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || loading) return;

    const history = [...messages];
    setMessages((current) => [
      ...current,
      { role: "user", content: trimmedQuestion },
    ]);
    setQuestion("");
    setLoading(true);
    setError("");

    try {
      const response = await sendChatMessage(boardId, trimmedQuestion, history);
      setMessages((current) => [
        ...current,
        { role: "assistant", content: response.reply },
      ]);
      if (response.actions.length > 0) {
        onBoardUpdate(response.board);
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to reach the AI."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside
      className="flex h-[600px] w-full shrink-0 flex-col rounded-2xl border border-[var(--stroke)] bg-white/90 shadow-[var(--shadow)] backdrop-blur lg:h-full lg:w-[300px] xl:w-[320px] 2xl:w-[400px]"
      aria-label="AI chat"
    >
      <div className="border-b border-[var(--stroke)] px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
          AI Assistant
        </p>
        <h2 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
          Board chat
        </h2>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={
              message.role === "user"
                ? "max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-[var(--secondary-purple)] px-3.5 py-2 text-sm text-white"
                : "max-w-[85%] self-start whitespace-pre-wrap rounded-2xl rounded-bl-md border border-[var(--stroke)] bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--navy-dark)]"
            }
          >
            {message.content}
          </div>
        ))}
        {loading ? (
          <div className="self-start rounded-2xl rounded-bl-md border border-[var(--stroke)] px-3.5 py-2 text-sm text-[var(--gray-text)]">
            Thinking...
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm font-semibold text-red-700">
            {error}
          </p>
        ) : null}
      </div>
      <form onSubmit={handleSubmit} className="border-t border-[var(--stroke)] p-3">
        <label className="sr-only" htmlFor="chat-question">
          Ask the AI
        </label>
        <div className="flex items-end gap-2 rounded-2xl border border-[var(--stroke)] bg-white p-2 transition focus-within:border-[var(--primary-blue)]">
          <textarea
            id="chat-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about or change the board..."
            rows={2}
            className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-sm text-[var(--navy-dark)] outline-none"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Send"
            title="Send"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary-blue)] text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SendIcon />
          </button>
        </div>
      </form>
    </aside>
  );
};
