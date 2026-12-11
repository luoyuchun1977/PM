# Frontend guide

## Purpose

This directory contains the existing Next.js Kanban MVP demo. It is currently a client-side demo, with board state kept in React memory. It is not yet configured for static export or backend persistence.

## Main files

- `src/app/page.tsx`: Entry route at `/`; renders `KanbanBoard`.
- `src/app/layout.tsx`: Root document and global font/layout setup.
- `src/app/globals.css`: Tailwind setup and project CSS variables.
- `src/components/KanbanBoard.tsx`: Board state and drag/drop orchestration.
- `src/components/KanbanColumn.tsx`: Fixed-column UI, renaming, card creation, and drop target.
- `src/components/KanbanCard.tsx`: Sortable card UI and deletion.
- `src/components/NewCardForm.tsx`: Add-card form.
- `src/lib/kanban.ts`: Board types, seed data, card ID creation, and card movement logic.

## Current behavior

- The demo renders five fixed columns: Backlog, Discovery, In Progress, Review, and Done.
- Column titles are editable inputs.
- Cards can be added, removed, reordered, and moved between columns.
- Drag/drop uses `@dnd-kit/core` and `@dnd-kit/sortable`.
- All state begins from `initialData` in `src/lib/kanban.ts`.
- Reloading resets all board changes.

## Existing design

- The app uses Next.js 16, React 19, Tailwind CSS 4, and TypeScript.
- The project accent colors are the same ones defined in the root `AGENTS.md`.
- Components use CSS variable names for the navy, blue, purple, yellow, gray, surface, stroke, and shadow styles.

## Tests

- `src/components/KanbanBoard.test.tsx`: React Testing Library board behavior.
- `src/lib/kanban.test.ts`: Card move and reorder logic.
- `tests/kanban.spec.ts`: Playwright rendering and interaction tests.
- Unit tests run with `npm run test:unit`.
- End-to-end tests run with `npm run test:e2e`.

## Development conventions

- Keep board logic in `src/lib/kanban.ts` or clearly extracted state helpers.
- Preserve the fixed five-column MVP layout.
- Use existing component and test patterns.
- Do not add authentication, persistence, or API calls until the corresponding implementation parts.
- Run the smallest relevant test set before broader validation.
