"use client";
import { useState } from "react";
import { ArrowRight, Loader2, LogIn, Sparkles } from "lucide-react";
import { safeNextPath } from "../lib/auth";

export default function LoginPage({ nextPath }: { nextPath?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"credentials" | "demo" | null>(null);
  const [error, setError] = useState("");

  const target = safeNextPath(nextPath);

  async function submit(body: { mode: "demo" } | { mode: "credentials"; email: string; password: string }) {
    setBusy(body.mode);
    setError("");
    try {
      const res = await fetch("/login/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not sign in. Please try again.");
        setBusy(null);
        return;
      }
      window.location.assign(target);
    } catch {
      setError("Could not reach the server. Please try again.");
      setBusy(null);
    }
  }

  function handleCredentials(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    submit({ mode: "credentials", email, password });
  }

  return (
    <div className="login-page">
      <div className="login-wrap">
        <div className="login-brand">
          <img src="/plenum.svg" width="30" height="32" alt="" />
          <span>Plenum</span>
        </div>

        <section className="login-card" aria-labelledby="login-heading">
          <div className="login-head">
            <h1 id="login-heading">Sign in</h1>
            <p className="muted">Site visit copilot for planners and installers.</p>
          </div>

          <form className="stack" onSubmit={handleCredentials}>
            <label className="field">
              Email
              <input
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy !== null}
                required
              />
            </label>
            <label className="field">
              Password
              <input
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy !== null}
                required
              />
            </label>

            {error && (
              <p className="share-gate-error" role="alert">
                {error}
              </p>
            )}

            <button className="btn primary big block" type="submit" disabled={busy !== null}>
              {busy === "credentials" ? <Loader2 className="spin" /> : <LogIn />}
              Sign in
            </button>
          </form>

          <div className="login-divider" aria-hidden="true">
            <span>or</span>
          </div>

          <div className="login-demo">
            <button
              className="btn demo-btn big block"
              type="button"
              disabled={busy !== null}
              onClick={() => submit({ mode: "demo" })}
            >
              {busy === "demo" ? <Loader2 className="spin" /> : <Sparkles />}
              Continue with demo account
              <ArrowRight />
            </button>
            <p className="hint">No login required · Opens the Berlin demo workspace directly</p>
          </div>
        </section>
      </div>
    </div>
  );
}
