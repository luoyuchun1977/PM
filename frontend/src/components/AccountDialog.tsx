"use client";

import { useEffect, useState, type FormEvent } from "react";
import { clearSession } from "@/lib/auth";
import { changePassword, deleteAccount } from "@/lib/board-api";
import { CloseIcon } from "@/components/icons";

type AccountDialogProps = {
  username: string;
  onClose: () => void;
};

const inputClass =
  "mt-1 w-full rounded-lg border border-[var(--stroke)] px-3 py-2 text-sm font-normal text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]";
const labelClass = "block text-sm font-semibold text-[var(--navy-dark)]";

export const AccountDialog = ({ username, onClose }: AccountDialogProps) => {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordMessage, setPasswordMessage] = useState({ text: "", ok: false });
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (next !== confirm) {
      setPasswordMessage({ text: "New passwords do not match.", ok: false });
      return;
    }
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setPasswordMessage({ text: "Password changed. Other sessions were signed out.", ok: true });
    } catch (reason) {
      setPasswordMessage({ text: reason instanceof Error ? reason.message : "Unable to change the password.", ok: false });
    }
  };

  const submitDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!window.confirm("Delete your account and all of its boards? This cannot be undone.")) return;
    try {
      await deleteAccount(deletePassword);
      clearSession();
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "Unable to delete the account.");
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[var(--navy-dark)]/30 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-title"
        className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-[var(--stroke)] bg-white p-6 shadow-[var(--shadow)]"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">Account</p>
            <h2 id="account-title" className="font-display text-xl font-semibold text-[var(--navy-dark)]">
              {username}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-2 text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
          >
            <CloseIcon />
          </button>
        </div>

        <form onSubmit={submitPassword} className="mt-6 space-y-3">
          <h3 className="font-display text-base font-semibold text-[var(--navy-dark)]">Change password</h3>
          <label className={labelClass}>
            Current password
            <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} autoComplete="current-password" required />
          </label>
          <label className={labelClass}>
            New password
            <input type="password" value={next} onChange={(e) => setNext(e.target.value)} className={inputClass} autoComplete="new-password" minLength={8} required />
          </label>
          <label className={labelClass}>
            Confirm new password
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} autoComplete="new-password" required />
          </label>
          {passwordMessage.text ? (
            <p role="status" className={passwordMessage.ok ? "text-sm font-semibold text-green-700" : "text-sm font-semibold text-red-700"}>
              {passwordMessage.text}
            </p>
          ) : null}
          <button type="submit" className="rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110">
            Change password
          </button>
        </form>

        <form onSubmit={submitDelete} className="mt-6 space-y-3 border-t border-[var(--stroke)] pt-6">
          <h3 className="font-display text-base font-semibold text-red-700">Delete account</h3>
          <p className="text-sm text-[var(--gray-text)]">This removes your account and every board in it.</p>
          <label className={labelClass}>
            Password
            <input type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} className={inputClass} autoComplete="current-password" required />
          </label>
          {deleteError ? (
            <p role="alert" className="text-sm font-semibold text-red-700">{deleteError}</p>
          ) : null}
          <button type="submit" className="rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50">
            Delete account
          </button>
        </form>
      </section>
    </div>
  );
};
