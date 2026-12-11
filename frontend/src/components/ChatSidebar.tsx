"use client";

import { useState, type FormEvent } from "react";
import {
  sendChatMessage,
  type ChatMessage,
} from "@/lib/board-api";
import type { BoardData } from "@/lib/kanban";

type ChatSidebarProps = {
  onBoardUpdate: (board: BoardData) => void;
};

export const ChatSidebar = ({ onBoardUpdate }: ChatSidebarProps) => {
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
      const response = await sendChatMessage(trimmedQuestion, history);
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
      className="flex h-[calc(100vh-6rem)] min-h-[520px] flex-col rounded-[32px] border border-[var(--stroke)] bg-white/90 shadow-[var(--shadow)] backdrop-blur"
      aria-label="AI chat"
    >
      <div className="border-b border-[var(--stroke)] px-5 py-5">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
          AI Assistant
        </p>
        <h2 className="mt-2 font-display text-xl font-semibold text-[var(--navy-dark)]">
          Board chat
        </h2>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={
              message.role === "user"
                ? "ml-8 rounded-2xl bg-[var(--secondary-purple)] px-4 py-3 text-sm text-white"
                : "mr-8 rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--navy-dark)]"
            }
          >
            {message.content}
          </div>
        ))}
        {loading ? (
          <div className="mr-8 rounded-2xl border border-[var(--stroke)] px-4 py-3 text-sm text-[var(--gray-text)]">
            Thinking...
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm font-semibold text-red-700">
            {error}
          </p>
        ) : null}
      </div>
      <form onSubmit={handleSubmit} className="border-t border-[var(--stroke)] p-4">
        <label className="sr-only" htmlFor="chat-question">
          Ask the AI
        </label>
        <textarea
          id="chat-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about or change the board..."
          rows={3}
          className="w-full resize-none rounded-2xl border border-[var(--stroke)] bg-white px-4 py-3 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="mt-3 w-full rounded-full bg-[var(--primary-blue)] px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </aside>
  );
};
