"use client";

import { useState, type FormEvent } from "react";
import { saveSession } from "@/lib/auth";
import { login, register } from "@/lib/board-api";

type Mode = "signin" | "register";

const inputClass =
  "mt-2 w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-3 font-normal outline-none focus:border-[var(--primary-blue)]";

export const SignIn = () => {
  const [mode, setMode] = useState<Mode>("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const registering = mode === "register";

  const switchMode = () => {
    setMode(registering ? "signin" : "register");
    setError("");
    setPassword("");
    setConfirm("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (registering && password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = registering ? await register(username, password) : await login(username, password);
      saveSession({ token: response.token, username: response.user.username });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in.");
      setBusy(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center px-6">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <section className="relative w-full max-w-md rounded-[32px] border border-[var(--stroke)] bg-white/90 p-8 shadow-[var(--shadow)] backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
          Kanban Studio
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-[var(--navy-dark)]">
          {registering ? "Create account" : "Sign in"}
        </h1>
        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          <label className="block text-sm font-semibold text-[var(--navy-dark)]">
            Username
            <input
              name="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className={inputClass}
              autoComplete="username"
              required
              {...(registering && { minLength: 3, maxLength: 32, pattern: "[A-Za-z0-9_.\\-]+" })}
            />
          </label>
          <label className="block text-sm font-semibold text-[var(--navy-dark)]">
            Password
            <input
              name="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
              autoComplete={registering ? "new-password" : "current-password"}
              required
              {...(registering && { minLength: 8 })}
            />
          </label>
          {registering ? (
            <label className="block text-sm font-semibold text-[var(--navy-dark)]">
              Confirm password
              <input
                name="confirm"
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                className={inputClass}
                autoComplete="new-password"
                required
              />
            </label>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-semibold text-red-700">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
          >
            {registering ? "Create account" : "Sign in"}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-[var(--gray-text)]">
          {registering ? "Already have an account?" : "New here?"}{" "}
          <button
            type="button"
            onClick={switchMode}
            className="font-semibold text-[var(--primary-blue)] hover:underline"
          >
            {registering ? "Sign in instead" : "Create an account"}
          </button>
        </p>
      </section>
    </main>
  );
};
