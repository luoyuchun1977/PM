"use client";

import { useEffect, useState, type FormEvent } from "react";
import { clearSession, type Session } from "@/lib/auth";
import * as api from "@/lib/board-api";
import type { BoardSummary } from "@/lib/board-api";
import { AccountDialog } from "@/components/AccountDialog";
import { BoardMenu } from "@/components/BoardMenu";
import { KanbanBoard } from "@/components/KanbanBoard";
import { PlusIcon, SignOutIcon, UserIcon } from "@/components/icons";

type WorkspaceProps = {
  session: Session;
};

const activeBoardKey = (username: string) => `pm-active-board:${username}`;

const summarize = (board: { id: string; title: string }): BoardSummary => ({
  id: board.id,
  title: board.title,
  createdAt: "",
  cardCount: 0,
});

export const Workspace = ({ session }: WorkspaceProps) => {
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const [firstTitle, setFirstTitle] = useState("");

  const select = (boardId: string | null) => {
    setActiveId(boardId);
    if (boardId) localStorage.setItem(activeBoardKey(session.username), boardId);
  };

  useEffect(() => {
    api
      .listBoards()
      .then((list) => {
        setBoards(list);
        const stored = localStorage.getItem(activeBoardKey(session.username));
        setActiveId(list.some((board) => board.id === stored) ? stored : (list[0]?.id ?? null));
      })
      .catch((reason: Error) => setError(reason.message));
  }, [session.username]);

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Something went wrong.");
    }
  };

  const createBoard = (title: string) =>
    run(async () => {
      const board = await api.createBoard(title);
      setBoards((current) => [...(current ?? []), summarize(board)]);
      select(board.id);
    });

  const renameBoard = (title: string) =>
    run(async () => {
      if (!activeId) return;
      const board = await api.renameBoard(activeId, title);
      setBoards((current) => (current ?? []).map((item) => (item.id === board.id ? { ...item, title: board.title } : item)));
    });

  const deleteBoard = () =>
    run(async () => {
      const board = boards?.find((item) => item.id === activeId);
      if (!board || !window.confirm(`Delete "${board.title}" and all of its cards?`)) return;
      await api.deleteBoard(board.id);
      const remaining = (boards ?? []).filter((item) => item.id !== board.id);
      setBoards(remaining);
      select(remaining[0]?.id ?? null);
    });

  const signOut = async () => {
    await api.logout().catch(() => undefined);
    clearSession();
  };

  const submitFirstBoard = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (firstTitle.trim()) createBoard(firstTitle.trim()).then(() => setFirstTitle(""));
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden lg:h-screen">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.18)_0%,_rgba(117,57,145,0.05)_55%,_transparent_75%)]" />

      <header className="relative z-20 flex items-center justify-between gap-4 border-b border-[var(--stroke)] bg-white/80 px-4 py-3 backdrop-blur lg:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <span className="h-8 w-1.5 shrink-0 rounded-full bg-[var(--accent-yellow)]" />
          <h1 className="whitespace-nowrap font-display text-2xl font-semibold text-[var(--navy-dark)]">
            Kanban Studio
          </h1>
          {boards ? (
            <BoardMenu
              boards={boards}
              activeId={activeId}
              onSelect={select}
              onCreate={createBoard}
              onRename={renameBoard}
              onDelete={deleteBoard}
            />
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            className="flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-[var(--navy-dark)] transition hover:bg-white"
            aria-label={`Account settings for ${session.username}`}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--primary-blue)]/10 text-[var(--primary-blue)]">
              <UserIcon className="h-4 w-4" />
            </span>
            <span className="hidden sm:inline">{session.username}</span>
          </button>
          <button
            type="button"
            onClick={signOut}
            className="flex items-center gap-2 rounded-full border border-[var(--stroke)] bg-white px-4 py-2 text-sm font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
          >
            <SignOutIcon />
            Sign out
          </button>
        </div>
      </header>

      {error ? (
        <p
          role="alert"
          className="relative mx-4 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 lg:mx-6"
        >
          {error}
        </p>
      ) : null}

      {boards === null && !error ? (
        <p className="relative p-6 text-sm font-semibold text-[var(--gray-text)]">Loading boards...</p>
      ) : null}

      {boards && activeId ? <KanbanBoard key={activeId} boardId={activeId} /> : null}

      {boards && boards.length === 0 ? (
        <div className="relative flex flex-1 items-center justify-center p-6">
          <form
            onSubmit={submitFirstBoard}
            className="w-full max-w-sm rounded-3xl border border-[var(--stroke)] bg-white/90 p-6 text-center shadow-[var(--shadow)]"
          >
            <h2 className="font-display text-xl font-semibold text-[var(--navy-dark)]">No boards yet</h2>
            <p className="mt-1 text-sm text-[var(--gray-text)]">Create a board to start planning.</p>
            <div className="mt-4 flex gap-2">
              <input
                value={firstTitle}
                onChange={(event) => setFirstTitle(event.target.value)}
                placeholder="Board name"
                aria-label="Board name"
                className="min-w-0 flex-1 rounded-full border border-[var(--stroke)] px-4 py-2 text-sm outline-none focus:border-[var(--primary-blue)]"
              />
              <button
                type="submit"
                className="flex items-center gap-1 rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
              >
                <PlusIcon />
                Create board
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {accountOpen ? <AccountDialog username={session.username} onClose={() => setAccountOpen(false)} /> : null}
    </div>
  );
};
