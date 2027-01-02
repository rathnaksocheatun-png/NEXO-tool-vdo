"use client";

import { useEffect, useMemo, useState } from "react";

type GroupItem = { id: number; name: string; url: string };
const STARTER: GroupItem[] = Array.from({ length: 30 }, (_, index) => ({ id: index + 1, name: `Facebook Group ${index + 1}`, url: "" }));

export default function GroupsPage() {
  const [groups, setGroups] = useState<GroupItem[]>(STARTER);
  const [selected, setSelected] = useState<number[]>([]);
  const [caption, setCaption] = useState("");
  const [groupLink, setGroupLink] = useState("");
  const [addingGroup, setAddingGroup] = useState(false);
  const [queueIndex, setQueueIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");


  useEffect(() => {
    let active = true;
    fetch("/api/groups", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load your Groups.");
        if (active && Array.isArray(data.groups) && data.groups.length === 30) setGroups(data.groups);
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Could not load Groups."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedGroups = useMemo(() => groups.filter((group) => selected.includes(group.id)), [groups, selected]);
  const queue = selectedGroups.filter((group) => /^https:\/\/(www\.)?facebook\.com\//i.test(group.url.trim()));
  const missingLinks = selectedGroups.length - queue.length;
  const currentGroup = queue[queueIndex] ?? null;

  function toggleGroup(id: number) {
    if (!groups.find((group) => group.id === id)?.url) return;
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  async function addGroup() {
    const value = groupLink.trim();
    if (!value) { setError("Paste a Facebook Group link first."); return; }
    let parsed: URL;
    try {
      parsed = new URL(value);
      if (parsed.protocol !== "https:" || !/(^|\\.)facebook\\.com$/i.test(parsed.hostname) || !parsed.pathname.startsWith("/groups/")) throw new Error();
    } catch {
      setError("Use a valid Facebook Group link, such as https://www.facebook.com/groups/123456/");
      return;
    }
    const slot = groups.find((group) => !group.url);
    if (!slot) { setError("Your 30 Group slots are full. Remove a Group before adding another."); return; }

    setAddingGroup(true); setError(""); setStatus("");
    let name = `Facebook Group ${slot.id}`;
    let nameDetected = false;
    try {
      const preview = await fetch("/api/groups/preview", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: parsed.toString() }),
      });
      const previewData = await preview.json();
      if (preview.ok && typeof previewData.name === "string" && previewData.name.trim()) {
        name = previewData.name.trim();
        nameDetected = true;
      }
    } catch {
      // A private Group link can still be saved without public name metadata.
    }

    const nextGroups = groups.map((group) => group.id === slot.id ? { ...group, name, url: parsed.toString() } : group);
    try {
      const response = await fetch("/api/groups", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ groups: nextGroups }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not add this Group.");
      setGroups(nextGroups);
      setGroupLink("");
      setStatus(nameDetected
        ? `Added “${name}” to Group ${slot.id} and saved it to your account.`
        : `Added the link to Group ${slot.id} and saved it. Facebook did not reveal its name, so the Group button uses a default label.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this Group.");
    } finally {
      setAddingGroup(false);
    }
  }

  async function copyCaption() {
    if (!caption.trim()) return;
    try { await navigator.clipboard.writeText(caption); setStatus("Caption copied."); }
    catch { setError("Copy is unavailable in this browser. Select the caption and copy it manually."); }
  }

  function openCurrentGroup() {
    if (!currentGroup) return;
    window.open(currentGroup.url.trim(), "_blank", "noopener,noreferrer");
  }

  return (
    <main className="shell">
      <header className="top">
        <a href="/dashboard" className="brand" style={{ color: "inherit", textDecoration: "none" }}>NE<span>X</span>O</a>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <a href="/dashboard" className="pill" style={{ textDecoration: "none" }}>← Dashboard</a>
          <a href="/build" className="pill" style={{ textDecoration: "none" }}>Quick Publish</a>
        </div>
      </header>
      <section className="hero">
        <div>
          <div className="eyebrow">NEXO GROUP MANAGER</div>
          <h1>Your 30 Facebook Groups.</h1>
          <p className="muted" style={{ maxWidth: 720, lineHeight: 1.7 }}>Save your Groups to your NEXO account, paste many links at once, then open selected Groups one by one to share manually.</p>
        </div>
      </section>
      {error && <div role="alert" className="panel" style={{ borderColor: "#713d3d", color: "#ffb8b8", marginBottom: 16 }}>{error}</div>}
      {status && <div role="status" className="panel" style={{ borderColor: "#35523a", marginBottom: 16 }}>{status}</div>}

      <section className="panel">
        <div className="eyebrow">01 / ADD GROUP</div>
        <h2 style={{ margin: "8px 0" }}>Paste a Group link</h2>
        <p className="muted" style={{ fontSize: 13 }}>Paste one Facebook Group URL and tap Add now. NEXO will try to detect its name, add it to the next empty Group button, and save automatically.</p>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <input type="url" value={groupLink}
            onChange={(event) => setGroupLink(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") void addGroup(); }}
            placeholder="https://www.facebook.com/groups/..."
            aria-label="Facebook Group link"
            style={{ flex: "1 1 240px", minWidth: 0, padding: 12, borderRadius: 10, border: "1px solid var(--line)", background: "#080d0a", color: "var(--white)" }} />
          <button type="button" className="button" onClick={() => void addGroup()} disabled={addingGroup || loading || !groupLink.trim()}>
            {addingGroup ? "Adding…" : "Add now"}
          </button>
        </div>
      </section>

      <section className="section panel">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <div><div className="eyebrow">02 / GROUP LIST</div><h2 style={{ margin: "8px 0 4px" }}>Groups 1–30</h2></div>
          <span className="pill">{selected.length} selected</span>
        </div>
        {loading ? <p className="muted">Loading your saved Group list…</p> : (
          <div style={{ display: "grid", gap: 9, marginTop: 14 }}>
            {groups.map((group) => {
              const isSelected = selected.includes(group.id);
              const hasLink = Boolean(group.url);
              return (
                <button key={group.id} type="button" disabled={!hasLink} aria-pressed={isSelected}
                  onClick={() => toggleGroup(group.id)}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                    padding: 13, textAlign: "left", border: `1px solid ${isSelected ? "var(--green)" : "var(--line)"}`,
                    borderRadius: 11, background: isSelected ? "#142219" : "#0b100e",
                    color: "var(--white)", cursor: hasLink ? "pointer" : "default", opacity: hasLink ? 1 : 0.55,
                  }}>
                  <span style={{ minWidth: 0, display: "grid", gap: 4 }}>
                    <strong style={{ overflowWrap: "anywhere" }}>Group {group.id} · {hasLink ? group.name : "Waiting for link"}</strong>
                    {hasLink && <span className="muted" style={{ fontSize: 11, overflowWrap: "anywhere" }}>{group.url}</span>}
                  </span>
                  <span className="pill" style={{ flexShrink: 0, background: isSelected ? "var(--green)" : "transparent", color: isSelected ? "#07110a" : "var(--muted)" }}>
                    {isSelected ? "Selected ✓" : hasLink ? "Select" : "Empty"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 15 }}>
          <button type="button" className="pill" onClick={() => setSelected(groups.filter((group) => group.url).map((group) => group.id))} style={{ background: "transparent" }}>Select all with links</button>
          <button type="button" className="pill" onClick={() => setSelected([])} style={{ background: "transparent" }}>Clear selection</button>
        </div>
      </section>

      <section className="section panel">
        <div className="eyebrow">03 / SHARE CONTENT</div>
        <h2 style={{ margin: "8px 0 12px" }}>Caption</h2>
        <textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={4} maxLength={5000} placeholder="Write or paste your Group post caption…" style={{ display: "block", width: "100%", padding: 12, borderRadius: 10, border: "1px solid var(--line)", background: "#080d0a", color: "var(--white)" }} />
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 9, flexWrap: "wrap" }}>
          <span className="muted" style={{ fontSize: 12 }}>{caption.length}/5000</span>
          <button type="button" className="pill" onClick={() => void copyCaption()} disabled={!caption.trim()} style={{ background: "transparent" }}>Copy caption</button>
        </div>
        <p className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>For Group photos/videos, attach media inside Facebook manually. Facebook does not provide a supported way for this website to prefill media into every Group composer.</p>
      </section>

      <section className="section panel">
        <div className="eyebrow">04 / MANUAL SHARE QUEUE</div>
        <h2 style={{ margin: "8px 0" }}>Open selected Groups one by one</h2>
        <p className="muted">{selected.length === 0 ? "Select Groups above." : `${queue.length} valid Group link(s) selected. ${missingLinks ? `${missingLinks} selected row(s) need a valid URL.` : "All selected links are ready."}`}</p>
        {queue.length > 0 && <div style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 14 }}>
          <div className="status">GROUP {Math.min(queueIndex + 1, queue.length)} OF {queue.length}</div>
          <h3>{currentGroup?.name}</h3>
          <p className="muted" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{currentGroup?.url}</p>
          <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
            <button type="button" className="button" onClick={openCurrentGroup}>Open in Facebook ↗</button>
            <button type="button" className="pill" disabled={queueIndex >= queue.length - 1} onClick={() => setQueueIndex((n) => n + 1)} style={{ background: "transparent" }}>Next Group →</button>
            <button type="button" className="pill" onClick={() => setQueueIndex(0)} style={{ background: "transparent" }}>Start again</button>
          </div>
        </div>}
        <p className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>NEXO only opens the Group link. Review the Group rules and manually paste the caption, attach media and tap Post in Facebook.</p>
      </section>

      <section className="section panel">
        <div className="eyebrow">05 / TELEGRAM BOT LINK</div>
        <h2 style={{ margin: "8px 0" }}>Add Groups from Telegram</h2>
        <p className="muted" style={{ lineHeight: 1.6, marginBottom: 0 }}>The website now stores your 30 Groups in your NEXO account. Telegram Bot pairing can be connected next; it requires a Telegram Bot token and a one-time secure pairing code. Facebook may block public Group-name lookup for private Groups, so manual name entry will remain available.</p>
      </section>
      <footer className="footer"><a href="/dashboard" style={{ color: "var(--muted)" }}>Back to Dashboard</a></footer>
    </main>
  );
}
