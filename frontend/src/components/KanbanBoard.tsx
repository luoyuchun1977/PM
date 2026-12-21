"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { moveCard, type BoardData } from "@/lib/kanban";
import * as boardApi from "@/lib/board-api";
import { ChatSidebar } from "@/components/ChatSidebar";

type KanbanBoardProps = {
  boardId: string;
};

export const KanbanBoard = ({ boardId }: KanbanBoardProps) => {
  const [board, setBoard] = useState<BoardData>({ id: boardId, title: "", columns: [], cards: {} });
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    boardApi.getBoard(boardId)
      .then(setBoard)
      .catch(() => setLoadError("Unable to load the board."))
      .finally(() => setLoading(false));
  }, [boardId]);

  // Apply a board mutation. On failure, show the message and reload the
  // server's board so the UI drops any optimistic or unsaved local change.
  const mutate = (request: Promise<BoardData>, message: string) =>
    request
      .then((next) => {
        setBoard(next);
        setError("");
      })
      .catch(() => {
        setError(message);
        return boardApi.getBoard(boardId).then(setBoard);
      })
      .catch(() => setError("Unable to refresh the board."));

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const cardsById = useMemo(() => board.cards, [board.cards]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);

    if (!over || active.id === over.id) {
      return;
    }

    const nextBoard = {
      ...board,
      columns: moveCard(board.columns, active.id as string, over.id as string),
    };
    setBoard(nextBoard);

    const targetColumn = nextBoard.columns.find((column) =>
      column.cardIds.includes(active.id as string)
    );
    if (!targetColumn) return;
    const position = targetColumn.cardIds.indexOf(active.id as string);
    mutate(
      boardApi.moveCardApi(boardId, active.id as string, targetColumn.id, position),
      "Unable to move the card."
    );
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    setBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((column) =>
        column.id === columnId ? { ...column, title } : column
      ),
    }));
  };

  const handleRenameColumnBlur = (columnId: string, title: string) =>
    mutate(boardApi.renameColumn(boardId, columnId, title), "Unable to rename the column.");

  const handleAddCard = (columnId: string, title: string, details: string) =>
    mutate(boardApi.createCard(boardId, columnId, title, details), "Unable to create the card.");

  const handleDeleteCard = (columnId: string, cardId: string) =>
    mutate(boardApi.deleteCard(boardId, cardId), "Unable to delete the card.");

  const handleEditCard = (cardId: string, title: string, details: string) =>
    mutate(boardApi.editCard(boardId, cardId, title, details), "Unable to edit the card.");

  const activeCard = activeCardId ? cardsById[activeCardId] : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {loadError || error ? (
        <p
          role="alert"
          className="mx-4 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 lg:mx-6"
        >
          {loadError || error}
        </p>
      ) : null}

      <main className="relative flex min-h-0 flex-1 flex-col gap-4 p-4 lg:flex-row lg:p-6">
        {loading ? (
          <p className="text-sm font-semibold text-[var(--gray-text)]">Loading board...</p>
        ) : null}
        {!loading && !loadError ? (
          <>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <div className="min-h-0 min-w-0 flex-1 overflow-x-auto">
                <section className="grid h-full grid-cols-[repeat(5,minmax(180px,1fr))] gap-3">
                  {board.columns.map((column) => (
                    <KanbanColumn
                      key={column.id}
                      column={column}
                      cards={column.cardIds.map((cardId) => board.cards[cardId]).filter(Boolean)}
                      onRename={handleRenameColumn}
                      onAddCard={handleAddCard}
                      onDeleteCard={handleDeleteCard}
                      onEditCard={handleEditCard}
                      onRenameBlur={handleRenameColumnBlur}
                    />
                  ))}
                </section>
              </div>
              <DragOverlay>
                {activeCard ? (
                  <div className="w-[260px] rotate-2">
                    <KanbanCardPreview card={activeCard} />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
            <ChatSidebar boardId={boardId} onBoardUpdate={setBoard} />
          </>
        ) : null}
      </main>
    </div>
  );
};
