"use client";

import { useCallback, useEffect, useState } from "react";

type PageOption = {
  id: string;
  pageId: string;
  name: string;
  hasToken: boolean;
};

type DraftItem = {
  id: string;
  pageRecordId: string;
  title: string;
  caption: string;
  format: "TEXT" | "PHOTO" | "VIDEO" | "REEL" | "STORY";
  mediaUrl: string | null;
  watermarkText: string | null;
  status: string;
  scheduledAt: string | null;
  metaPostId: string | null;
  updatedAt: string;
  page: { id: string; pageId: string; name: string };
};

export default function BuildPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [pages, setPages] = useState<PageOption[]>([]);
  const [drafts, setDrafts] = useState<DraftItem[]>([]);

  // AI suggestion state
  const [topic, setTopic] = useState("");
  const [format, setFormat] = useState<"TEXT" | "PHOTO" | "VIDEO" | "REEL" | "STORY">("TEXT");
  const [language, setLanguage] = useState<"en" | "km">("en");
  const [suggestion, setSuggestion] = useState("");
  const [aiMode, setAiMode] = useState<string>("");
  const [aiNote, setAiNote] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  // Persistent draft form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pageRecordId, setPageRecordId] = useState("");
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [watermarkText, setWatermarkText] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadWorkspace = useCallback(async () => {
    try {
      const meRes = await fetch("/api/auth/me", { cache: "no-store" });
      if (!meRes.ok) {
        setAuthenticated(false);
        return;
      }
      setAuthenticated(true);
      const [pagesRes, draftsRes] = await Promise.all([
        fetch("/api/pages", { cache: "no-store" }),
        fetch("/api/drafts", { cache: "no-store" }),
      ]);
      if (pagesRes.ok) {
        const pd = (await pagesRes.json()) as { pages: PageOption[] };
        setPages(pd.pages);
        if (pd.pages.length > 0 && !pageRecordId) {
          setPageRecordId(pd.pages[0].id);
          setSelectedPageIds([pd.pages[0].id]);
        }
      }
      if (draftsRes.ok) {
        const dd = (await draftsRes.json()) as { drafts: DraftItem[] };
        setDrafts(dd.drafts);
      }
    } catch {
      setAuthenticated(false);
    }
  }, [pageRecordId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setAiBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/phase5/ai-suggest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topic, format, language }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not generate draft");
      setSuggestion(data.result);
      setAiMode(data.mode || "local-template");
      setAiNote(data.note || "");
      if (!title.trim()) setTitle(topic.trim().slice(0, 140));
      setCaption(data.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setAiBusy(false);
    }
  }

  async function uploadMedia(file?: File) {
    if (!file) return;
    setUploading(true);
    setError("");
    setMessage("");
    try {
      const isImage = file.type.startsWith("image/");
      if (format === "PHOTO" && !isImage) throw new Error("Photo Post requires an image file.");
      if ((format === "VIDEO" || format === "REEL") && !file.type.startsWith("video/")) throw new Error("Choose a video file for this format.");\n      if (format === "STORY" && !isImage && !["video/mp4", "video/quicktime"].includes(file.type)) throw new Error("Story video must be MP4 or MOV.");\n      if (format === "STORY" && isImage && !["image/jpeg", "image/png", "image/gif"].includes(file.type)) throw new Error("Story photo must be JPEG, PNG, or GIF.");\n      if (format === "STORY" && isImage && file.size > 10 * 1024 * 1024) throw new Error("Facebook Story photos must be 10 MB or smaller.");
      const signResponse = await fetch("/api/media/upload-url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fileName: file.name, contentType: file.type, sizeBytes: file.size }) });
      const signed = await signResponse.json();
      if (!signResponse.ok) throw new Error(signed.error || "Could not prepare upload.");
      const putResponse = await fetch(signed.uploadUrl, { method: "PUT", headers: signed.headers, body: file });
      if (!putResponse.ok) throw new Error("Upload failed. Check the storage bucket CORS settings and try again.");
      setMediaUrl(signed.mediaUrl);
      setMessage("Upload complete. Your Publish button is ready below.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function quickPublish() {
    if (selectedPageIds.length === 0) { setError("Select at least one Facebook Page."); return; }
    if (selectedPageIds.length > 4) { setError("You can publish to up to 4 Pages at a time."); return; }
    if (editingId && selectedPageIds.length !== 1) { setError("An existing draft can be edited for one Page at a time. Start a new post to publish to multiple Pages."); return; }
    if (format !== "STORY" && !caption.trim()) { setError("Add a caption before publishing."); return; }
    if (["PHOTO", "VIDEO", "REEL"].includes(format) && !mediaUrl) { setError("Upload your image or video first."); return; }
    if (!["TEXT", "PHOTO", "VIDEO", "REEL", "STORY"].includes(format)) { setError("Choose a supported publishing format."); return; }

    const selectedPages = pages.filter((item) => selectedPageIds.includes(item.id));
    if (selectedPages.length !== selectedPageIds.length) { setError("One or more selected Pages are no longer connected. Refresh and try again."); return; }
    const destinations = selectedPages.map((page) => page.name).join(", ");
    if (!window.confirm(`Publish this ${format.toLowerCase()} post to ${selectedPages.length} Facebook Page(s): ${destinations}?`)) return;

    setPublishBusy(true); setError(""); setMessage("");
    const outcomes: Array<{ pageName: string; success: boolean; detail?: string }> = [];
    try {
      for (const page of selectedPages) {
        try {
          const payload = {
            pageRecordId: page.id,
            title: (title.trim() || caption.trim().slice(0, 100) || "Quick post").slice(0, 140),
            caption: caption.trim(),
            format,
            mediaUrl: mediaUrl.trim() || null,
            watermarkText: watermarkText.trim() || null,
          };
          const draftResponse = await fetch(editingId ? `/api/drafts/${editingId}` : "/api/drafts", {
            method: editingId ? "PATCH" : "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          const draftData = await draftResponse.json();
          if (!draftResponse.ok || !draftData.draft?.id) {
            throw new Error(draftData.error || "Could not prepare the post.");
          }

          const publishResponse = await fetch("/api/publish", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ draftId: draftData.draft.id, confirmDestination: true, idempotencyKey: crypto.randomUUID() }),
          });
          const result = await publishResponse.json();
          if (!publishResponse.ok) throw new Error(result.error || "Facebook publishing failed.");
          outcomes.push({ pageName: result.pageName || page.name, success: true });
        } catch (err) {
          outcomes.push({
            pageName: page.name,
            success: false,
            detail: err instanceof Error ? err.message : "Facebook publishing failed.",
          });
        }
      }

      const successCount = outcomes.filter((item) => item.success).length;
      const failed = outcomes.filter((item) => !item.success);
      const failedSummary = failed.map((item) => `${item.pageName}: ${item.detail}`).join(" | ");
      setMessage(`Published to ${successCount} of ${outcomes.length} selected Page(s).${failedSummary ? ` Failed: ${failedSummary}. Saved failed posts can be retried from Your Saved Drafts.` : ""}`);
      setEditingId(null); setTitle(""); setCaption(""); setMediaUrl(""); setWatermarkText(""); setSuggestion("");
      await loadWorkspace();
    } finally {
      setPublishBusy(false);
    }
  }

  async function publishDraft(draftId: string) {
    if (!draftId) {
      setError("Save this draft first, then you can publish it.");
      return;
    }
    const selectedDraft = drafts.find((draft) => draft.id === draftId);
    const destination = selectedDraft?.page.name || "the selected Facebook Page";
    if (!window.confirm(`Publish this saved post to ${destination} now? This action cannot be undone.`)) return;
    setPublishBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/publish", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ draftId, confirmDestination: true, idempotencyKey: crypto.randomUUID() }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Facebook publishing failed.");
      setMessage(`Published successfully to ${data.pageName || "Facebook Page"}. Post ID: ${data.postId}`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Facebook publishing failed.");
    } finally {
      setPublishBusy(false);
    }
  }

  function reopenDraft(draft: DraftItem) {
    setEditingId(draft.id);
    setPageRecordId(draft.pageRecordId);
    setSelectedPageIds([draft.pageRecordId]);
    setTitle(draft.title);
    setCaption(draft.caption);
    setFormat(draft.format);
    setWatermarkText(draft.watermarkText || "");
    setMediaUrl(draft.mediaUrl || "");
    setMessage(`Editing draft: "${draft.title}"`);
    setError("");
  }

  function resetDraftForm() {
    setEditingId(null);
    setSelectedPageIds(pageRecordId ? [pageRecordId] : []);
    setTitle("");
    setCaption("");
    setWatermarkText("");
    setMediaUrl("");
    setMessage("");
    setError("");
  }

  async function deleteDraft(id: string, draftTitle: string) {
    if (!window.confirm(`Delete draft "${draftTitle}"?`)) return;
    setError("");
    setMessage("");
    const r = await fetch(`/api/drafts/${id}`, { method: "DELETE" });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setError(d.error || "Could not delete draft.");
      return;
    }
    if (editingId === id) resetDraftForm();
    setMessage("Draft deleted.");
    await loadWorkspace();
  }

  const inputStyle = {
    display: "block",
    width: "100%",
    marginTop: 8,
    padding: 12,
    borderRadius: 10,
    border: "1px solid var(--line)",
    background: "#080d0a",
    color: "var(--white)",
  } as const;

  return (
    <main className="shell">
      <header className="top">
        <a href={authenticated ? "/dashboard" : "/"} className="brand" style={{ color: "inherit", textDecoration: "none" }}>
          NE<span>X</span>O
        </a>
        <div style={{ display: "flex", gap: 10 }}>
          <a href={authenticated ? "/dashboard" : "/"} className="pill" style={{ textDecoration: "none" }}>
            ← {authenticated ? "DASHBOARD" : "LOGIN"}
          </a>
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">NEXO BUILD STUDIO</div>
          <h1>Build your next<br />Facebook post.</h1>
          <p className="muted">Create Text, Photo, Video, Reel, or Story drafts for your connected Facebook Page. Publish directly to your connected Facebook Page without a manual Save Draft step.</p>
        </div>
      </section>

      {error && (
        <div role="alert" className="panel" style={{ borderColor: "#713d3d", background: "#281616", color: "#ffb8b8", marginBottom: 18 }}>
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="panel" style={{ borderColor: "#35523a", marginBottom: 18 }}>
          {message}
        </div>
      )}

      <div className="build-layout">
        <section className="panel">
          <div className="eyebrow" style={{ marginBottom: 12 }}>1. CONTENT IDEA GENERATOR</div>
          <form onSubmit={generate} style={{ display: "grid", gap: 16 }}>
            <label>
              What is your post about?
              <textarea
                required
                minLength={3}
                maxLength={300}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Example: 5 tips for small business owners..."
                rows={4}
                style={inputStyle}
              />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <label>
                Format
                <select value={format} onChange={(e) => setFormat(e.target.value as "TEXT" | "PHOTO" | "VIDEO" | "REEL" | "STORY")} style={inputStyle}>
                  <option value="TEXT">Text Post</option>
                  <option value="PHOTO">Photo Post</option>
                  <option value="VIDEO">Video Post</option>
                  <option value="REEL">Reel</option>
                  <option value="STORY">Facebook Story (Photo or Video)</option>
                </select>
              </label>
              <label>
                Language
                <select value={language} onChange={(e) => setLanguage(e.target.value as "en" | "km")} style={inputStyle}>
                  <option value="en">English</option>
                  <option value="km">Khmer</option>
                </select>
              </label>
            </div>
            <button className="button" disabled={aiBusy || topic.trim().length < 3}>
              {aiBusy ? "Generating draft…" : "Generate content draft ↗"}
            </button>
          </form>

          {suggestion && (
            <div className="section">
              <div className="eyebrow">
                {aiMode === "provider" ? "AI MODEL OUTPUT" : "LOCAL TEMPLATE DRAFT"}
              </div>
              <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", lineHeight: 1.7, background: "#080d0a", border: "1px solid var(--line)", padding: 14, borderRadius: 12 }}>
                {suggestion}
              </pre>
              {aiNote && <p className="muted" style={{ fontSize: 12 }}>{aiNote}</p>}
              <button
                type="button"
                className="pill"
                style={{ background: "transparent", cursor: "pointer" }}
                onClick={() => navigator.clipboard.writeText(suggestion)}
              >
                Copy draft
              </button>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="eyebrow" style={{ marginBottom: 12 }}>
            2. QUICK PUBLISH
          </div>

          {authenticated === false ? (
            <div>
              <p className="muted" style={{ lineHeight: 1.7 }}>
                Sign in with Facebook to persist drafts to your private workspace and assign them to your connected Pages.
              </p>
              <a href="/api/meta/connect" className="button" style={{ display: "inline-block", textDecoration: "none", marginTop: 8 }}>
                Continue with Facebook
              </a>
            </div>
          ) : pages.length === 0 ? (
            <div>
              <p className="muted" style={{ lineHeight: 1.7 }}>
                You don&apos;t have any connected Facebook Pages yet. Connect a Page before saving drafts.
              </p>
              <a href="/api/meta/connect" className="button" style={{ display: "inline-block", textDecoration: "none", marginTop: 8 }}>
                Connect Facebook Pages
              </a>
            </div>
          ) : (
            <form onSubmit={(event) => { event.preventDefault(); void quickPublish(); }} style={{ display: "grid", gap: 14 }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <strong>Target Facebook Pages</strong>
                  <span className="pill">{selectedPageIds.length}/4 selected</span>
                </div>
                <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                  {pages.map((p) => (
                    <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: 11, border: "1px solid var(--line)", borderRadius: 10, background: selectedPageIds.includes(p.id) ? "#142139" : "#0b1422" }}>
                      <input
                        type="checkbox"
                        checked={selectedPageIds.includes(p.id)}
                        disabled={publishBusy || (!selectedPageIds.includes(p.id) && selectedPageIds.length >= 4)}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          if (checked && selectedPageIds.length >= 4) {
                            setError("You can select up to 4 Pages at a time.");
                            return;
                          }
                          setSelectedPageIds((current) => checked
                            ? [...current.filter((id) => id !== p.id), p.id]
                            : current.filter((id) => id !== p.id));
                          setError("");
                        }}
                        style={{ width: 18, height: 18, accentColor: "var(--cyan)" }}
                      />
                      <span style={{ minWidth: 0 }}>
                        <strong>{p.name}</strong>
                        <span className="muted" style={{ display: "block", fontSize: 11 }}>Page ID: {p.pageId}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <p className="muted" style={{ fontSize: 12, margin: "7px 0 0" }}>Select up to 4 Pages. NEXO publishes one by one and reports each result.</p>
              </div>
              <label>
                Post title (optional)
                <input
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short internal title"
                  style={inputStyle}
                />
              </label>
              <label>
                Caption
                <textarea
                  maxLength={5000}
                  rows={5}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Write your Facebook post caption or message…"
                  style={inputStyle}
                />
              </label>
              {format !== "TEXT" && (
                <div>
                  <label>
                    Upload {format === "PHOTO" ? "Image" : format === "STORY" ? "Story Photo or Video" : "Video"}
                    <input
                      key={format}
                      type="file"
                      accept={format === "PHOTO" ? "image/jpeg,image/png,image/webp,image/gif" : format === "STORY" ? "image/jpeg,image/png,image/gif,video/mp4,video/quicktime" : "video/mp4,video/quicktime,video/webm"}
                      disabled={uploading}
                      onChange={(e) => void uploadMedia(e.target.files?.[0])}
                      style={{ ...inputStyle, padding: 10 }}
                    />
                  </label>
                  <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>Images up to 15 MB; videos up to 250 MB.</p>
                  {uploading && <p role="status" className="muted">Uploading media… please keep this page open.</p>}
                  {mediaUrl && (
                    <div style={{ marginTop: 12, padding: 12, border: "1px solid var(--line)", borderRadius: 12 }}>
                      {mediaUrl.toLowerCase().includes(".jpg") || mediaUrl.toLowerCase().includes(".jpeg") || mediaUrl.toLowerCase().includes(".png") || mediaUrl.toLowerCase().includes(".webp") || mediaUrl.toLowerCase().includes(".gif") ? (
                        <img src={mediaUrl} alt="Uploaded media preview" style={{ display: "block", maxWidth: "100%", maxHeight: 220, borderRadius: 8, objectFit: "contain" }} />
                      ) : (
                        <video src={mediaUrl} controls playsInline style={{ display: "block", maxWidth: "100%", maxHeight: 240, borderRadius: 8 }} />
                      )}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 8 }}>
                        <span className="muted" style={{ fontSize: 12 }}>Media uploaded and ready to publish</span>
                        <button type="button" className="pill" onClick={() => setMediaUrl("")} style={{ background: "transparent", cursor: "pointer" }}>Remove</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <label>
                Watermark text (metadata only — rendering disabled)
                <input
                  maxLength={60}
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  placeholder="@YourBrand"
                  style={inputStyle}
                />
              </label>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button className="button" disabled={publishBusy || uploading || selectedPageIds.length === 0 || (format !== "STORY" && !caption.trim()) || (format !== "TEXT" && !mediaUrl)}>
                  {publishBusy ? "Publishing…" : selectedPageIds.length > 1 ? `Publish to ${selectedPageIds.length} Pages` : "Publish Now"}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetDraftForm}
                    className="pill"
                    style={{ background: "transparent", cursor: "pointer", borderColor: "var(--line)", color: "var(--muted)" }}
                  >
                    New draft
                  </button>
                )}
              </div>
              <p className="muted" style={{ fontSize: 12, margin: "4px 0 0", lineHeight: 1.5 }}>
                Upload a photo/video or write a text post, then tap Publish Now. Facebook Stories use separate photo and video upload flows; Story captions are not sent by Meta. Story videos must be 3–60 seconds and vertical format is recommended. For personal use, keep this app in Development Mode and make sure your Facebook account has an app role and the connected Page grants the required publishing permissions.
              </p>
            </form>
          )}
        </section>
      </div>

      {authenticated && (
        <section className="section">
          <h2>Your Saved Drafts ({drafts.length})</h2>
          {drafts.length === 0 ? (
            <div className="panel">
              <p className="muted" style={{ margin: 0 }}>No saved drafts yet.</p>
            </div>
          ) : (
            <div className="tools">
              {drafts.map((d) => (
                <div key={d.id} className="panel tool">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="pill">{d.format}</span>
                    <span className="status">{d.status}</span>
                  </div>
                  <h3>{d.title}</h3>
                  <p>
                    Page: {d.page.name}<br />
                    Updated: {new Date(d.updatedAt).toLocaleString()}
                    {d.metaPostId ? <><br />Meta Post ID: {d.metaPostId}</> : null}
                  </p>
                  <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                    {["TEXT", "PHOTO", "VIDEO", "REEL"].includes(d.format) && (
                      <button
                        type="button"
                        onClick={() => void publishDraft(d.id)}
                        className="button"
                        disabled={publishBusy || !["DRAFT", "FAILED"].includes(d.status)}
                        style={{
                          background: d.status === "PUBLISHED" ? "#334155" : "linear-gradient(135deg, #16a34a, #0d9488)",
                          color: "#fff",
                          opacity: !["DRAFT", "FAILED"].includes(d.status) ? 0.65 : 1,
                        }}
                      >
                        {publishBusy && d.status === "PUBLISHING" ? "Publishing…" : d.status === "PUBLISHED" ? "Published ✓" : d.status === "PUBLISHING" ? "Publishing…" : "Publish Now ↗"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => reopenDraft(d)}
                      className="pill"
                      style={{ background: "transparent", cursor: "pointer" }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDraft(d.id, d.title)}
                      className="pill"
                      style={{ background: "transparent", cursor: "pointer", borderColor: "#713d3d", color: "#ffb8b8" }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}