"use client";

import { useEffect, useMemo, useState } from "react";

type GroupItem = { id: number; name: string; url: string };
const STARTER: GroupItem[] = Array.from({ length: 30 }, (_, index) => ({ id: index + 1, name: `Facebook Group ${index + 1}`, url: "" }));

export default function GroupsPage() {
  const [groups, setGroups] = useState<GroupItem[]>(STARTER);
  const [selected, setSelected] = useState<number[]>([]);
  const [caption, setCaption] = useState("");
  const [bulkLinks, setBulkLinks] = useState("");
  const [queueIndex, setQueueIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [namingId, setNamingId] = useState<number | null>(null);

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

  function updateGroup(id: number, field: "name" | "url", value: string) {
    setGroups((current) => current.map((group) => group.id === id ? { ...group, [field]: value } : group));
  }

  function applyBulkLinks() {
    const links = bulkLinks.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 30);
    if (!links.length) { setError("Paste one Facebook Group URL per line first."); return; }
    setGroups((current) => current.map((group, index) => {
      const url = links[index] ?? group.url;
      return { ...group, url, name: url && !group.url ? `Facebook Group ${group.id}` : group.name };
    }));
    setBulkLinks("");
    setError("");
    setStatus(`Added ${links.length} Group link(s). Tap Save Groups to sync them to your account.`);
  }

  async function saveGroups() {
    setSaving(true); setError(""); setStatus("");
    try {
      const response = await fetch("/api/groups", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ groups }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save Groups.");
      setStatus("Saved to your NEXO account. Your list will be available on other devices too.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save Groups.");
    } finally { setSaving(false); }
  }

  async function autoName(group: GroupItem) {
    if (!group.url.trim()) { setError(`Add the Group ${group.id} URL first.`); return; }
    setNamingId(group.id); setError(""); setStatus("");
    try {
      const response = await fetch("/api/groups/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: group.url }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Facebook did not provide a public Group name. You can type it manually.");
      updateGroup(group.id, "name", data.name);
      setStatus(`Group ${group.id} name detected: ${data.name}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not detect Group name."); }
    finally { setNamingId(null); }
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
        <div className="eyebrow">01 / BULK ADD</div>
        <h2 style={{ margin: "8px 0" }}>Paste Group links</h2>
        <p className="muted" style={{ fontSize: 13 }}>Paste up to 30 Facebook Group URLs, one per line. They will fill Group 1, Group 2, and so on.</p>
        <textarea value={bulkLinks} onChange={(event) => setBulkLinks(event.target.value)} rows={5} placeholder={"https://www.facebook.com/groups/123...\nhttps://www.facebook.com/groups/456..."} style={{ display: "block", width: "100%", padding: 12, borderRadius: 10, border: "1px solid var(--line)", background: "#080d0a", color: "var(--white)" }} />
        <button type="button" className="button" onClick={applyBulkLinks} style={{ marginTop: 10 }}>Fill Group rows</button>
      </section>

      <section className="section panel">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <div><div className="eyebrow">02 / GROUP LIST</div><h2 style={{ margin: "8px 0 4px" }}>Groups 1–30</h2></div>
          <span className="pill">{selected.length} selected</span>
        </div>
        {loading ? <p className="muted">Loading your saved Group list…</p> : (
          <div style={{ display: "grid", gap: 9, marginTop: 14 }}>
            {groups.map((group) => (
              <div key={group.id} style={{ display: "grid", gridTemplateColumns: "28px minmax(0, 1fr)", gap: 9, padding: 10, border: "1px solid var(--line)", borderRadius: 11, background: selected.includes(group.id) ? "#142219" : "#0b100e" }}>
                <input type="checkbox" aria-label={`Select Group ${group.id}`} checked={selected.includes(group.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, group.id] : current.filter((id) => id !== group.id))} style={{ width: 19, height: 19, marginTop: 10, accentColor: "var(--green)" }} />
                <div style={{ minWidth: 0, display: "grid", gap: 7 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong style={{ minWidth: 70 }}>Group {group.id}</strong>
                    <input aria-label={`Group ${group.id} name`} value={group.name} onChange={(event) => updateGroup(group.id, "name", event.target.value)} placeholder="Group name" style={{ minWidth: 0, flex: 1, padding: 9, borderRadius: 8, border: "1px solid var(--line)", background: "#080d0a", color: "var(--white)" }} />
                  </div>
                  <input aria-label={`Group ${group.id} URL`} type="url" value={group.url} onChange={(event) => updateGroup(group.id, "url", event.target.value)} placeholder="Paste Facebook Group link" style={{ width: "100%", boxSizing: "border-box", padding: 9, borderRadius: 8, border: "1px solid var(--line)", background: "#080d0a", color: "var(--white)" }} />
                  <button type="button" className="pill" disabled={namingId === group.id || !group.url} onClick={() => void autoName(group)} style={{ justifySelf: "start", background: "transparent", cursor: "pointer" }}>{namingId === group.id ? "Checking…" : "Detect Group name"}</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 15 }}>
          <button type="button" className="button" onClick={() => void saveGroups()} disabled={saving || loading}>{saving ? "Saving…" : "Save Groups to Account"}</button>
          <button type="button" className="pill" onClick={() => setSelected(groups.filter((g) => g.url).map((g) => g.id))} style={{ background: "transparent" }}>Select all with links</button>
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
