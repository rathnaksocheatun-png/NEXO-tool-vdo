"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function LoginScreen() {
  const params = useSearchParams();
  const facebook = params.get("facebook");
  const reason = params.get("reason");
  const [signedInName, setSignedInName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.authenticated && data.user) {
          setSignedInName(data.user.name || "Facebook user");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <section style={{ width: "100%", maxWidth: 460 }}>
        <div style={{ textAlign: "center", marginBottom: 34 }}>
          <div style={{ fontFamily: "Space Grotesk", fontWeight: 700, fontSize: 34, letterSpacing: 3 }}>
            NE<span style={{ color: "var(--green)" }}>X</span>O
          </div>
          <div className="eyebrow" style={{ marginTop: 12 }}>FACEBOOK VIDEO PUBLISHING</div>
        </div>
        <div className="panel" style={{ padding: 30 }}>
          {facebook === "connected" || signedInName ? (
            <>
              <div className="icon" style={{ marginBottom: 20 }}>✓</div>
              <h1 style={{ fontFamily: "Space Grotesk", fontSize: 27, margin: "0 0 10px" }}>
                {signedInName ? `Welcome back, ${signedInName}` : "Facebook connected"}
              </h1>
              <p className="muted" style={{ lineHeight: 1.7 }}>
                Your Facebook session is active. Manage your connected Pages, create persistent content drafts, and review publishing readiness in the dashboard.
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18 }}>
                <a className="button" href="/dashboard" style={{ textDecoration: "none" }}>
                  Open Dashboard ↗
                </a>
                <a className="pill" href="/build" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
                  Build Studio
                </a>
              </div>
            </>
          ) : (
            <>
              <h1 style={{ fontFamily: "Space Grotesk", fontSize: 28, margin: "0 0 10px" }}>Welcome to NEXO</h1>
              <p className="muted" style={{ lineHeight: 1.7, marginBottom: 26 }}>
                Sign in with Facebook to securely discover and manage the Pages you are authorized to access. Facebook Login is the only supported sign-in method for this MVP.
              </p>
              {facebook === "error" && (
                <div
                  role="alert"
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    border: "1px solid #713d3d",
                    background: "#281616",
                    color: "#ffb8b8",
                    fontSize: 13,
                    marginBottom: 18,
                  }}
                >
                  {reason || "Facebook connection failed. Please try again."}
                </div>
              )}
              {facebook === "cancelled" && (
                <div
                  role="status"
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    border: "1px solid var(--line)",
                    color: "var(--muted)",
                    fontSize: 13,
                    marginBottom: 18,
                  }}
                >
                  Facebook connection was cancelled.
                </div>
              )}
              <a
                href="/api/meta/connect"
                className="button"
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 10,
                  textDecoration: "none",
                  width: "100%",
                  padding: 15,
                }}
              >
                <span style={{ fontSize: 18 }}>f</span> Continue with Facebook
              </a>
              <p className="muted" style={{ fontSize: 12, lineHeight: 1.6, marginTop: 20 }}>
                You will be redirected to Facebook to approve access. NEXO does not ask for or store your Facebook password.
              </p>
              <div
                style={{
                  borderTop: "1px solid var(--line)",
                  marginTop: 22,
                  paddingTop: 18,
                  fontSize: 12,
                  color: "var(--muted)",
                  textAlign: "center",
                }}
              >
                By continuing, you agree to our{" "}
                <a href="/privacy" style={{ color: "var(--green)" }}>Privacy Policy</a> and{" "}
                <a href="/data-deletion" style={{ color: "var(--green)" }}>Data Deletion</a>.
              </div>
            </>
          )}
        </div>
        <p style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", marginTop: 22 }}>
          NEXO · Secure Facebook Page connection
        </p>
      </section>
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<main className="shell">Loading NEXO…</main>}>
      <LoginScreen />
    </Suspense>
  );
}
