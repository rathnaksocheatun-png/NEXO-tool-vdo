"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

type UserSummary = {
  id: string;
  name: string | null;
  email: string | null;
  counts: { pages: number; jobs: number; snapshots: number };
};

type PageItem = {
  id: string;
  pageId: string;
  name: string;
  hasToken: boolean;
  tokenExpiresAt: string | null;
  draftCount: number;
};

type HealthStatus = {
  metaGraphApiVersion: string;
  aiProviderConfigured: boolean;
  aiMode: string;
  storageConfigured: boolean;
  watermarkWorkerConfigured: boolean;
  publishingEnabled: boolean;
  notice: string;
};

type AnalyticsState = {
  status: string;
  note?: string;
  snapshots: Array<{ id: string; pageId: string; date: string; views: number | null; reach: number | null; engagements: number | null }>;
};

function DashboardInner() {
  const params = useSearchParams();
  const warning = params.get("warning");
  const [user, setUser] = useState<UserSummary | null>(null);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyPageId, setBusyPageId] = useState<string | null>(null);
  const [syncingPageId, setSyncingPageId] = useState<string | null>(null);
  const [analyticsNotice, setAnalyticsNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [meRes, healthRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/health", { cache: "no-store" }),
      ]);
      if (healthRes.ok) {
        setHealth((await healthRes.json()) as HealthStatus);
      }
      if (meRes.status === 401) {
        setUser(null);
        setLoading(false);
        return;
      }
      if (!meRes.ok) throw new Error("Failed to load account status.");
      const meData = (await meRes.json()) as { user: UserSummary };
      setUser(meData.user);

      const [pagesRes, analyticsRes] = await Promise.all([
        fetch("/api/pages", { cache: "no-store" }),
        fetch("/api/analytics", { cache: "no-store" }),
      ]);
      if (pagesRes.ok) {
        const pd = (await pagesRes.json()) as { pages: PageItem[] };
        setPages(pd.pages);
      }
      if (analyticsRes.ok) {
        setAnalytics((await analyticsRes.json()) as AnalyticsState);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function disconnectPage(id: string, name: string) {
    if (!window.confirm(`Disconnect "${name}"? This removes the stored encrypted token and associated drafts for this Page.`)) {
      return;
    }
    setBusyPageId(id);
    setError("");
    try {
      const res = await fetch(`/api/pages/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not disconnect Page.");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disconnect Page.");
    } finally {
      setBusyPageId(null);
    }
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  }

  async function syncAnalytics(pageRecordId: string, pageName: string) {
    setSyncingPageId(pageRecordId);
    setError("");
    setAnalyticsNotice("");
    try {
      const response = await fetch("/api/analytics/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pageRecordId, days: 30 }),
      });
      const data = (await response.json()) as { error?: string; message?: string; status?: string };
      if (!response.ok) throw new Error(data.error || "Could not sync Page Insights.");
      setAnalyticsNotice(data.message || `Insights sync finished for ${pageName}.`);
      const analyticsRes = await fetch("/api/analytics", { cache: "no-store" });
      if (analyticsRes.ok) setAnalytics((await analyticsRes.json()) as AnalyticsState);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync Page Insights.");
    } finally {
      setSyncingPageId(null);
    }
  }

  if (loading) {
    return <main className="shell">Loading dashboard…</main>;
  }

  if (!user) {
    return (
      <main className="shell">
        <header className="top">
          <a href="/" className="brand" style={{ color: "inherit", textDecoration: "none" }}>
            NE<span>X</span>O
          </a>
        </header>
        <section className="panel" style={{ maxWidth: 520, margin: "60px auto", textAlign: "center", padding: 36 }}>
          <h1 style={{ fontFamily: "Space Grotesk", marginTop: 0 }}>Sign in required</h1>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            Connect your Facebook account to view your Pages, drafts, and analytics.
          </p>
          <a className="button" href="/api/meta/connect" style={{ display: "inline-block", textDecoration: "none", marginTop: 12 }}>
            Continue with Facebook
          </a>
        </section>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="top">
        <a href="/dashboard" className="brand" style={{ color: "inherit", textDecoration: "none" }}>
          NE<span>X</span>O
        </a>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <a href="/build" className="pill" style={{ textDecoration: "none" }}>Build Studio</a>
          <a href="/groups" className="pill" style={{ textDecoration: "none" }}>Group Sharing</a>
          <a href="/data-deletion" className="pill" style={{ textDecoration: "none", borderColor: "var(--line)", color: "var(--muted)" }}>
            Account &amp; Deletion
          </a>
          <button onClick={signOut} className="pill" style={{ background: "transparent", cursor: "pointer", borderColor: "var(--line)", color: "var(--white)" }}>
            Sign out
          </button>
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">WORKSPACE DASHBOARD</div>
          <h1>Hello, {user.name || "Creator"}.</h1>
          <p className="muted">Manage your connected Facebook Pages, saved drafts, and publishing readiness.</p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <a href="/api/meta/connect" className="pill" style={{ textDecoration: "none" }}>Reconnect Facebook</a>
          <a href="/build" className="button" style={{ textDecoration: "none" }}>Open Build Studio ↗</a>
          <a href="/groups" className="pill" style={{ textDecoration: "none" }}>Group Sharing Assistant ↗</a>
        </div>
      </section>

      {error && (
        <div role="alert" className="panel" style={{ borderColor: "#713d3d", background: "#281616", color: "#ffb8b8", marginBottom: 18 }}>
          {error}
        </div>
      )}

      {warning === "no_pages" && (
        <div role="status" className="panel" style={{ borderColor: "#5a4d22", marginBottom: 18 }}>
          Facebook connected, but no manageable Pages were returned. Ensure your account manages at least one Page and granted <code>pages_show_list</code>.
        </div>
      )}
      {warning === "pages_fetch_failed" && (
        <div role="alert" className="panel" style={{ borderColor: "#713d3d", marginBottom: 18 }}>
          Signed in successfully, but fetching your Facebook Pages failed. Please reconnect Facebook to retry.
        </div>
      )}
      {warning === "partial_pages" && (
        <div role="status" className="panel" style={{ borderColor: "#5a4d22", marginBottom: 18 }}>
          Only the first batch of Pages was synced. Reconnect if you manage a large number of Pages.
        </div>
      )}

      <section className="grid">
        <div className="panel">
          <div className="status">CONNECTED PAGES</div>
          <div className="metric">{pages.length}</div>
          <div className="muted" style={{ fontSize: 13 }}>Authorized via Meta OAuth</div>
        </div>
        <div className="panel">
          <div className="status">SAVED DRAFTS</div>
          <div className="metric">{user.counts.jobs}</div>
          <div className="muted" style={{ fontSize: 13 }}>Scoped to your account</div>
        </div>
        <div className="panel">
          <div className="status">AI MODE</div>
          <div className="metric" style={{ fontSize: 22 }}>{health?.aiProviderConfigured ? "Provider" : "Template"}</div>
          <div className="muted" style={{ fontSize: 13 }}>{health?.aiProviderConfigured ? "Server-side AI connected" : "Local template fallback"}</div>
        </div>
        <div className="panel">
          <div className="status">LIVE PUBLISHING</div>
          <div className="metric" style={{ fontSize: 22 }}>{health?.publishingEnabled ? "Enabled" : "Disabled"}</div>
          <div className="muted" style={{ fontSize: 13 }}>Meta OAuth &amp; private storage configured</div>
        </div>
      </section>

      <section className="section">
        <h2>Connected Facebook Pages</h2>
        {pages.length === 0 ? (
          <div className="panel">
            <p className="muted" style={{ marginTop: 0 }}>No Facebook Pages are currently connected to your account.</p>
            <a href="/api/meta/connect" className="button" style={{ display: "inline-block", textDecoration: "none" }}>
              Connect Facebook Pages
            </a>
          </div>
        ) : (
          <div className="tools">
            {pages.map((page) => (
              <div key={page.id} className="panel tool">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div className="icon">f</div>
                  <span className="pill" style={{ borderColor: page.hasToken ? "#35523a" : "#713d3d", color: page.hasToken ? "var(--green)" : "#ffb8b8" }}>
                    {page.hasToken ? "Token encrypted" : "Reconnect needed"}
                  </span>
                </div>
                <h3>{page.name}</h3>
                <p>Page ID: {page.pageId}<br />Saved drafts: {page.draftCount}</p>
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  <a href="/build" className="pill" style={{ textDecoration: "none" }}>Quick post</a>
                  <button
                    type="button"
                    className="pill"
                    disabled={syncingPageId === page.id || !page.hasToken}
                    onClick={() => void syncAnalytics(page.id, page.name)}
                    style={{ background: "transparent", cursor: "pointer" }}
                  >
                    {syncingPageId === page.id ? "Syncing…" : "Sync Insights"}
                  </button>
                  <button
                    disabled={busyPageId === page.id}
                    onClick={() => disconnectPage(page.id, page.name)}
                    className="pill"
                    style={{ background: "transparent", cursor: "pointer", borderColor: "#713d3d", color: "#ffb8b8" }}
                  >
                    {busyPageId === page.id ? "Removing…" : "Disconnect"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <h2>Analytics</h2>
        <div className="panel">
          {analyticsNotice && <p role="status" className="muted" style={{ marginTop: 0 }}>{analyticsNotice}</p>}
          {!analytics || analytics.status !== "ok" ? (
            <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
              {analytics?.note || "No analytics snapshots available yet. NEXO never fabricates metrics."}
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)", color: "var(--muted)" }}>
                    <th style={{ padding: "8px 6px" }}>Date</th>
                    <th style={{ padding: "8px 6px" }}>Page ID</th>
                    <th style={{ padding: "8px 6px" }}>Views</th>
                    <th style={{ padding: "8px 6px" }}>Unique viewers</th>
                    <th style={{ padding: "8px 6px" }}>Post engagements</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.snapshots.map((row) => (
                    <tr key={row.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: "8px 6px" }}>{new Date(row.date).toISOString().slice(0, 10)}</td>
                      <td style={{ padding: "8px 6px" }}>{row.pageId}</td>
                      <td style={{ padding: "8px 6px" }}>{row.views ?? "—"}</td>
                      <td style={{ padding: "8px 6px" }}>{row.reach ?? "—"}</td>
                      <td style={{ padding: "8px 6px" }}>{row.engagements ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted" style={{ fontSize: 12, lineHeight: 1.6, marginBottom: 0 }}>Use Sync Insights on a connected Page to refresh the last 30 days. Meta may update metrics about once per day; Insights require read_insights, the Page ANALYZE task, and at least 100 Page likes.</p>
        </div>
      </section>

      <section className="section">
        <h2>Platform Readiness</h2>
        <div className="tools">
          <div className="panel tool">
            <h3>Meta Graph API</h3>
            <p>Configured version: <code>{health?.metaGraphApiVersion || "v27.0"}</code>. Publishing: <code>pages_show_list</code>, <code>pages_read_engagement</code>, <code>pages_manage_posts</code>. Insights: <code>read_insights</code> plus the Page ANALYZE task.</p>
          </div>
          <div className="panel tool">
            <h3>Media Storage &amp; Upload</h3>
            <p>{health?.storageConfigured ? "Private S3-compatible object storage configured." : "Disabled: configure S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY to enable secure video uploads."}</p>
          </div>
          <div className="panel tool">
            <h3>Watermark Transcoding</h3>
            <p>{health?.watermarkWorkerConfigured ? "Watermark worker endpoint configured." : "Disabled: configure WATERMARK_WORKER_URL alongside private object storage to enable video watermark rendering."}</p>
          </div>
        </div>
      </section>

      <footer className="footer">
        <a href="/privacy" style={{ color: "var(--muted)", marginRight: 16 }}>Privacy Policy</a>
        <a href="/data-deletion" style={{ color: "var(--muted)" }}>Data Deletion</a>
      </footer>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<main className="shell">Loading dashboard…</main>}>
      <DashboardInner />
    </Suspense>
  );
}

