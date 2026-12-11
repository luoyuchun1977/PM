"use client";

import { useState } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { SignIn } from "@/components/SignIn";
import { clearSession, isAuthenticated } from "@/lib/auth";

export default function Home() {
  const [authenticated, setAuthenticated] = useState(isAuthenticated);

  const handleSignOut = () => {
    clearSession();
    setAuthenticated(false);
  };

  if (!authenticated) {
    return <SignIn onSignIn={() => setAuthenticated(true)} />;
  }

  return <KanbanBoard onSignOut={handleSignOut} />;
}
