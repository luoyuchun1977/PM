"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import clsx from "clsx";
import type { BoardSummary } from "@/lib/board-api";
import { BoardIcon, CheckIcon, ChevronDownIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/icons";

type BoardMenuProps = {
  boards: BoardSummary[];
  activeId: string | null;
  onSelect: (boardId: string) => void;
  onCreate: (title: string) => Promise<void>;
  onRename: (title: string) => Promise<void>;
  onDelete: () => Promise<void>;
};

const fieldClass =
  "min-w-0 flex-1 rounded-lg border border-[var(--stroke)] px-2.5 py-1.5 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]";

export const BoardMenu = ({ boards, activeId, onSelect, onCreate, onRename, onDelete }: BoardMenuProps) => {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameTitle, setRenameTitle] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const active = boards.find((board) => board.id === activeId);

  const close = () => {
    setOpen(false);
    setRenaming(false);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const submitCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newTitle.trim()) return;
    await onCreate(newTitle.trim());
    setNewTitle("");
    close();
  };

  const submitRename = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!renameTitle.trim()) return;
    await onRename(renameTitle.trim());
    close();
  };

  const removeBoard = async () => {
    close();
    await onDelete();
  };

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Board: ${active ? active.title : "none"}`}
        className="flex min-w-0 max-w-[320px] items-center gap-2 rounded-full border border-[var(--stroke)] bg-white px-3.5 py-2 text-sm font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)]"
      >
        <BoardIcon className="h-4 w-4 shrink-0 text-[var(--primary-blue)]" />
        <span className="truncate">{active ? active.title : "No board"}</span>
        <ChevronDownIcon className="h-4 w-4 shrink-0 text-[var(--gray-text)]" />
      </button>

      {open ? (
        <div className="absolute left-0 top-full z-30 mt-2 w-80 rounded-2xl border border-[var(--stroke)] bg-white p-2 shadow-[var(--shadow)]">
          <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
            Your boards
          </p>
          <ul className="max-h-64 overflow-y-auto" aria-label="Your boards">
            {boards.map((board) => (
              <li key={board.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(board.id);
                    close();
                  }}
                  aria-current={board.id === activeId ? "true" : undefined}
                  className={clsx(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-[var(--surface)]",
                    board.id === activeId ? "font-semibold text-[var(--navy-dark)]" : "text-[var(--navy-dark)]/80"
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{board.title}</span>
                  {board.id === activeId ? <CheckIcon className="h-4 w-4 text-[var(--primary-blue)]" /> : null}
                </button>
              </li>
            ))}
          </ul>

          {active ? (
            <div className="mt-1 border-t border-[var(--stroke)] pt-1">
              {renaming ? (
                <form onSubmit={submitRename} className="flex gap-1.5 p-1">
                  <input
                    value={renameTitle}
                    onChange={(event) => setRenameTitle(event.target.value)}
                    aria-label="Board name"
                    className={fieldClass}
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="rounded-full bg-[var(--secondary-purple)] px-3 text-xs font-semibold text-white hover:brightness-110"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRenameTitle(active.title);
                    setRenaming(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-[var(--navy-dark)] transition hover:bg-[var(--surface)]"
                >
                  <PencilIcon className="h-4 w-4 text-[var(--gray-text)]" />
                  Rename board
                </button>
              )}
              <button
                type="button"
                onClick={removeBoard}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-red-600 transition hover:bg-red-50"
              >
                <TrashIcon className="h-4 w-4" />
                Delete board
              </button>
            </div>
          ) : null}

          <form onSubmit={submitCreate} className="mt-1 flex gap-1.5 border-t border-[var(--stroke)] p-1 pt-2">
            <input
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="New board name"
              aria-label="New board name"
              className={fieldClass}
            />
            <button
              type="submit"
              disabled={!newTitle.trim()}
              className="flex items-center gap-1 whitespace-nowrap rounded-full bg-[var(--secondary-purple)] px-3 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-40"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Create
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
};
