"use client";

import { useSyncExternalStore } from "react";
import { SignIn } from "@/components/SignIn";
import { Workspace } from "@/components/Workspace";
import { getSession, subscribe } from "@/lib/auth";

export default function Home() {
  // The server snapshot is undefined: the static export renders nothing until
  // the browser can read sessionStorage, so the first client render matches it.
  const session = useSyncExternalStore(subscribe, getSession, () => undefined);

  if (session === undefined) return null;
  if (session === null) return <SignIn />;
  // Keyed by user so switching accounts starts from a clean workspace.
  return <Workspace key={session.username} session={session} />;
}
