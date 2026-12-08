"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "Gagal masuk.");
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError("Tidak dapat menghubungi server.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow)]"
      >
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary)] text-white">
            <ShieldCheck size={24} />
          </span>
          <div>
            <h1 className="text-lg font-bold text-[var(--navy)]">ReconShield</h1>
            <p className="text-xs text-[var(--muted)]">Masuk ke konsol administrator</p>
          </div>
        </div>

        <label className="mb-3 block text-xs font-semibold text-[var(--navy)]">
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoFocus
            required
            className="mt-1 h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
          />
        </label>

        <label className="block text-xs font-semibold text-[var(--navy)]">
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
            className="mt-1 h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
          />
        </label>

        {error && <p className="mt-3 text-xs text-[var(--danger)]">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="mt-5 h-10 w-full rounded-lg bg-[var(--primary)] text-sm font-semibold text-white transition hover:bg-[var(--primary-dark)] disabled:opacity-60"
        >
          {submitting ? "Memeriksa…" : "Masuk"}
        </button>

        <p className="mt-4 text-center text-[11px] text-[var(--muted)]">
          Sesi berlaku 2 hari. Akses hanya untuk jaringan lab.
        </p>
      </form>
    </div>
  );
}