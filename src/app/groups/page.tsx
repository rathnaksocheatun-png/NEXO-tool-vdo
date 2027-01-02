"use client";

import { useEffect, useMemo, useState } from "react";

type GroupItem = { id: number; name: string; url: string };
const STORAGE_KEY = "nexo.manual-groups.v1";
const STARTER_GROUPS: GroupItem[] = Array.from({ length: 9 }, (_, index) => ({
  id: index + 1,
  name: `Facebook Group ${index + 1}`,
  url: "",
}));

export default function GroupsPage() {
  const [groups, setGroups] = useState<GroupItem[]>(STARTER_GROUPS);
  const [selected, setSelected] = useState<number[]>([]);
  const [caption, setCaption] = useState("");
  const [queueIndex, setQueueIndex] = useState(0);
  const [saved, setSaved] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GroupItem[];
        if (Array.isArray(parsed) && parsed.length === 9) setGroups(parsed);
      }
    } catch {
      // Ignore invalid local mock data and keep the starter list.
    }
    setReady(true);
  }, []);

  const selectedGroups = useMemo(
    () => groups.filter((group) => selected.includes(group.id)),
    [groups, selected],
  );
  const queue = selectedGroups.filter((group) => /^https:\/\/(www\.)?facebook\.com\//i.test(group.url.trim()));
  const missingLinks = selectedGroups.length - queue.length;
  const currentGroup = queue[queueIndex] ?? null;

  function updateGroup(id: number, field: "name" | "url", value: string) {
    setGroups((current) => current.map((group) => group.id === id ? { ...group, [field]: value } : group));
    setSaved(false);
  }

  function toggleGroup(id: number, checked: boolean) {
    setSelected((current) => checked
      ? current.length < 9 ? [...current, id] : current
      : current.filter((item) => item !== id));
    setQueueIndex(0);
  }

  function saveGroups() {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(groups));
    setSaved(true);
  }

  async function copyCaption() {
    if (!caption.trim()) return;
    try {
      await navigator.clipboard.writeText(caption);
    } catch {
      // The user can still select and copy the caption manually.
    }
  }

  function openCurrentGroup() {
    if (!currentGroup) return;
    window.open(currentGroup.url.trim(), "_blank", "noopener,noreferrer");
  }

  function nextGroup() {
    setQueueIndex((current) => Math.min(current + 1, Math.max(queue.length - 1, 0)));
  }

  return (
    <main className="shell">
      <header className="top">
        <a href="/dashboard" className="brand" style={{ color: "inherit", textDecoration: "none" }}>NE<span>X</span>O</a>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <a href="/dashboard" className="pill" style={{ textDecoration: "none" }}>← Dashboard</a>
          <a href="/build" className="pill" style={{ textDecoration: "none" }}>Build Studio</a>
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">NEXO GROUP SHARING ASSISTANT</div>
          <h1>Share with your groups.</h1>
          <p className="muted" style={{ maxWidth: 720, lineHeight: 1.7 }}>
            Choose up to 9 Facebook Groups, prepare one caption, then open each Group in Facebook and publish it yourself.
            This assistant does not auto-post or click Facebook controls.
          </p>
        </div>
      </section>

      <div className="panel" style={{ borderColor: "#5a4d22", marginBottom: 18 }}>
        <strong style={{ color: "#f5d98a" }}>Mockup mode</strong>
        <p className="muted" style={{ margin: "8px 0 0", lineHeight: 1.6 }}>
          The nine entries below are placeholders. Add the real Facebook Group URLs you have joined. Names and URLs are saved only in this browser on this device.
        </p>
      </div>

      <section className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div className="eyebrow">01 / YOUR GROUP LIST</div>
            <h2 style={{ margin: "8px 0 4px", fontFamily: "Space Grotesk" }}>Select up to 9 Groups</h2>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Paste each Group's Facebook URL below.</p>
          </div>
          <span className="pill">{selected.length} / 9 selected</span>
        </div>

        <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
          {groups.map((group) => {
            const checked = selected.includes(group.id);
            return (
              <div key={group.id} style={{ display: "grid", gridTemplateColumns: "28px minmax(0, 1fr)", gap: 10, padding: 14, border: "1px solid var(--line)", borderRadius: 12, background: checked ? "#142219" : "#0b100e" }}>
                <input
                  type="checkbox"
                  aria-label={`Select ${group.name}`}
                  checked={checked}
                  onChange={(event) => toggleGroup(group.id, event.target.checked)}
                  style={{ width: 19, height: 19, marginTop: 10, accentColor: "var(--green)" }}
                />
                <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
                  <input
                    aria-label={`Group ${group.id} name`}
                    value={group.name}
                    onChange={(event) => updateGroup(group.id, "name", event.target.value)}
                    placeholder={`Facebook Group ${group.id}`}
                    style={{ width: "100%", padding: 10, borderRadius: 9, border: "1px solid var(--line)", background: "#080d0a", color: "var(--white)" }}
                  />
                  <input
                    aria-label={`Group ${group.id} Facebook URL`}
                    type="url"
                    value={group.url}
                    onChange={(event) => updateGroup(group.id, "url", event.target.value)}
                    placeholder="https://www.facebook.com/groups/..."
                    style={{ width: "100%", padding: 10, borderRadius: 9, border: "1px solid var(--line)", background: "#080d0a", color: "var(--white)" }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
          <button type="button" className="button" onClick={saveGroups}>Save Group list</button>
          <button type="button" className="pill" onClick={() => setSelected(groups.map((group) => group.id))} style={{ background: "transparent", cursor: "pointer" }}>Select all 9</button>
          <button type="button" className="pill" onClick={() => { setSelected([]); setQueueIndex(0); }} style={{ background: "transparent", cursor: "pointer" }}>Clear selection</button>
          {saved && <span className="muted" role="status" style={{ alignSelf: "center", fontSize: 13 }}>Saved on this device</span>}
        </div>
      </section>

      <section className="section panel">
        <div className="eyebrow">02 / POST CONTENT</div>
        <h2 style={{ margin: "8px 0 12px", fontFamily: "Space Grotesk" }}>Prepare your caption</h2>
        <textarea
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          rows={5}
          maxLength={5000}
          placeholder="Paste or write the message you want to share in your selected Groups..."
          style={{ display: "block", width: "100%", padding: 13, borderRadius: 10, border: "1px solid var(--line)", background: "#080d0a", color: "var(--white)", resize: "vertical" }}
        />
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
          <span className="muted" style={{ fontSize: 12 }}>{caption.length} / 5000 characters</span>
          <button type="button" className="pill" onClick={() => void copyCaption()} disabled={!caption.trim()} style={{ background: "transparent", cursor: "pointer" }}>Copy caption</button>
        </div>
        <p className="muted" style={{ fontSize: 13, lineHeight: 1.6, marginBottom: 0 }}>
          For photos or videos, attach the media manually inside Facebook's Group post composer. A website cannot reliably prefill media into every Group composer.
        </p>
      </section>

      <section className="section panel">
        <div className="eyebrow">03 / MANUAL SHARE QUEUE</div>
        <h2 style={{ margin: "8px 0 8px", fontFamily: "Space Grotesk" }}>Open Groups one by one</h2>
        <p className="muted" style={{ lineHeight: 1.6 }}>
          {selected.length === 0
            ? "Select Groups above to build your manual sharing queue."
            : `${queue.length} selected Group link(s) ready. ${missingLinks ? `${missingLinks} selected Group(s) still need a valid Facebook URL.` : "All selected Groups have links."}`}
        </p>
        {queue.length > 0 && (
          <div style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 14, margin: "14px 0" }}>
            <div className="status">CURRENT GROUP · {Math.min(queueIndex + 1, queue.length)} OF {queue.length}</div>
            <h3 style={{ margin: "8px 0" }}>{currentGroup?.name}</h3>
            <p className="muted" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{currentGroup?.url}</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="button" className="button" onClick={openCurrentGroup}>Open in Facebook ↗</button>
              <button type="button" className="pill" disabled={queueIndex >= queue.length - 1} onClick={nextGroup} style={{ background: "transparent", cursor: "pointer" }}>Next Group →</button>
              <button type="button" className="pill" onClick={() => setQueueIndex(0)} style={{ background: "transparent", cursor: "pointer" }}>Start again</button>
            </div>
          </div>
        )}
        <ol style={{ color: "var(--muted)", lineHeight: 1.9, paddingLeft: 22 }}>
          <li>Tap Copy caption.</li>
          <li>Tap Open in Facebook. If Facebook is installed and handles the link, it may open the app; otherwise it opens in your browser.</li>
          <li>In Facebook, create the Group post, paste the caption, attach media if needed, review, and tap Post yourself.</li>
          <li>Return to NEXO and tap Next Group.</li>
        </ol>
        <p className="muted" style={{ fontSize: 12, lineHeight: 1.6, marginBottom: 0 }}>
          NEXO cannot guarantee Facebook will open the installed app, keep you signed in, or allow the same content in every Group. Group rules and Facebook limits still apply.
        </p>
      </section>

      <footer className="footer">
        <a href="/dashboard" style={{ color: "var(--muted)" }}>Back to Dashboard</a>
      </footer>
    </main>
  );
}
