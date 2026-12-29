"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function DataDeletionInner() {
  const params = useSearchParams();
  const code = params.get("code");
  const [authenticated, setAuthenticated] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneMessage, setDoneMessage] = useState("");

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => setAuthenticated(res.ok))
      .catch(() => setAuthenticated(false));
  }, []);

  async function handleDelete(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setDoneMessage("");
    try {
      const r = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: confirmText }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not delete account.");
      setDoneMessage(data.message || "Your account and connected data have been deleted.");
      setAuthenticated(false);
      setConfirmText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deletion failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <header className="top">
        <a className="brand" href={authenticated ? "/dashboard" : "/"} style={{ color: "inherit", textDecoration: "none" }}>
          NE<span>X</span>O
        </a>
        <a className="pill" href={authenticated ? "/dashboard" : "/"} style={{ textDecoration: "none" }}>
          ← {authenticated ? "DASHBOARD" : "HOME"}
        </a>
      </header>
      <article className="panel" style={{ maxWidth: 820, margin: "48px auto", lineHeight: 1.8 }}>
        <div className="eyebrow">ACCOUNT CONTROL</div>
        <h1>Data Deletion</h1>

        {code && (
          <div role="status" className="panel" style={{ borderColor: "#35523a", marginBottom: 20 }}>
            <strong>Meta Data Deletion Request Processed</strong>
            <br />
            Confirmation code: <code>{code}</code>
          </div>
        )}

        {doneMessage && (
          <div role="status" className="panel" style={{ borderColor: "#35523a", marginBottom: 20 }}>
            {doneMessage}
          </div>
        )}

        {error && (
          <div role="alert" className="panel" style={{ borderColor: "#713d3d", background: "#281616", color: "#ffb8b8", marginBottom: 20 }}>
            {error}
          </div>
        )}

        <h2>Self-service deletion (signed-in users)</h2>
        {authenticated ? (
          <form onSubmit={handleDelete} style={{ display: "grid", gap: 14, maxWidth: 520, marginBottom: 28 }}>
            <p className="muted" style={{ margin: 0 }}>
              This permanently deletes your NEXO user profile, connected Facebook Pages, encrypted Page access tokens, drafts, analytics snapshots, and AI suggestion history. This action cannot be undone.
            </p>
            <label>
              Type <code>DELETE MY NEXO ACCOUNT</code> to confirm:
              <input
                required
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE MY NEXO ACCOUNT"
                style={{
                  display: "block",
                  width: "100%",
                  marginTop: 8,
                  padding: 12,
                  borderRadius: 10,
                  border: "1px solid #713d3d",
                  background: "#080d0a",
                  color: "var(--white)",
                }}
              />
            </label>
            <button
              className="button"
              disabled={busy || confirmText !== "DELETE MY NEXO ACCOUNT"}
              style={{ background: "#c94c4c", color: "#fff" }}
            >
              {busy ? "Deleting account…" : "Permanently delete my account"}
            </button>
          </form>
        ) : (
          <p className="muted">
            To delete your data directly, <a href="/api/meta/connect" style={{ color: "var(--green)" }}>sign in with Facebook</a> and return to this page.
          </p>
        )}

        <h2>Automatic Meta callback</h2>
        <p>
          NEXO implements the Meta Data Deletion Request Callback at <code>/api/meta/data-deletion</code>. When you remove NEXO from your Facebook Apps and Websites settings and request data deletion, Meta sends a cryptographically signed request and NEXO deletes your matching records and returns a confirmation code.
        </p>

        <h2>Manual requests</h2>
        <p className="muted">
          Operator requirement: publish a verified support email and legal operator address in the{" "}
          <a href="/privacy" style={{ color: "var(--green)" }}>Privacy Policy</a> before public launch.
        </p>
      </article>
    </main>
  );
}

export default function DataDeletion() {
  return (
    <Suspense fallback={<main className="shell">Loading…</main>}>
      <DataDeletionInner />
    </Suspense>
  );
}