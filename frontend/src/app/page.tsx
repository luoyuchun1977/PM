"use client";

import { useSyncExternalStore } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { SignIn } from "@/components/SignIn";
import { clearSession, isAuthenticated, subscribe } from "@/lib/auth";

export default function Home() {
  // The server snapshot is null: the static export renders nothing until the
  // browser can read sessionStorage, so the first client render matches it.
  const authenticated = useSyncExternalStore(subscribe, isAuthenticated, () => null);

  if (authenticated === null) return null;
  if (!authenticated) return <SignIn />;
  return <KanbanBoard onSignOut={clearSession} />;
}
