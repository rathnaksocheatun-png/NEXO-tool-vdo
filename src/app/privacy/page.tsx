export default function Privacy() {
  return (
    <main className="shell">
      <header className="top">
        <a className="brand" href="/" style={{ color: "inherit", textDecoration: "none" }}>
          NE<span>X</span>O
        </a>
        <a className="pill" href="/" style={{ textDecoration: "none" }}>← HOME</a>
      </header>
      <article className="panel" style={{ maxWidth: 820, margin: "48px auto", lineHeight: 1.8 }}>
        <div className="eyebrow">LEGAL</div>
        <h1>Privacy Policy</h1>
        <p className="muted">Last updated: December 29, 2026</p>
        <h2>Information we handle</h2>
        <p>
          NEXO is designed to manage Facebook Page publishing workflows. When you sign in with Facebook, the service stores your basic Meta user identifier, display name, email (if granted), authorized Page identifiers and names, encrypted Page access tokens, drafts you create, and any analytics snapshots or AI suggestions associated with your account.
        </p>
        <h2>How information is used</h2>
        <p>
          Information is used strictly to authenticate you, discover and manage Facebook Pages you authorize, store your drafts, provide content suggestions, display analytics, enforce security, and execute data deletion requests.
        </p>
        <h2>Meta data</h2>
        <p>
          Facebook data is accessed only after you explicitly authorize the requested permissions. NEXO does not sell Meta platform data or use it outside the purposes disclosed here and permitted by Meta Platform Terms.
        </p>
        <h2>Security and retention</h2>
        <p>
          Page access tokens are encrypted at rest with AES-256-GCM before storage in PostgreSQL. User sessions use encrypted, HTTP-only, SameSite cookies (Secure in production). State-changing routes enforce same-origin CSRF checks and rate limits. Data is retained until you disconnect a Page or delete your account.
        </p>
        <h2>Your choices &amp; deletion</h2>
        <p>
          You may disconnect individual Pages from the Dashboard or permanently delete your account and all associated data on the{" "}
          <a href="/data-deletion" style={{ color: "var(--green)" }}>Data Deletion page</a>. NEXO also supports Meta&apos;s signed Data Deletion Request Callback at <code>/api/meta/data-deletion</code>.
        </p>
        <h2>Contact</h2>
        <p>
          Replace this paragraph with the legal operator&apos;s verified support email and business address before public launch.
        </p>
        <p className="muted">
          Launch requirement: this document is an engineering template, not legal advice. Complete operator identity, processors, retention periods, and monitored contact details before submitting for public Meta App Review.
        </p>
      </article>
    </main>
  );
}