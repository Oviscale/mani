"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CATEGORIES, LIMITS, TYPES } from "@/lib/http/validation";

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "ok"; id: number }
  | { kind: "error"; message: string };

/** Plain-language message for each outcome of POST /api/submit. */
function messageFor(httpStatus: number, retryAfter: string | null): string {
  if (httpStatus === 429) {
    const mins = Math.max(1, Math.ceil(Number(retryAfter ?? 600) / 60));
    return `You have sent several submissions. Please try again in about ${mins} minute${mins === 1 ? "" : "s"}.`;
  }
  if (httpStatus === 400) return "Some fields are missing or too long. Check the form and try again.";
  return "We could not save your submission just now. Please try again later.";
}

/** Form data to the API shape: trimmed, with empty optional fields left out. */
function toPayload(data: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["category", "type", "name", "where", "when", "source", "contributorName", "note"]) {
    const value = String(data.get(key) ?? "").trim();
    if (value !== "") out[key] = value;
  }
  return out;
}

export default function ContributePanel() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const firstFieldRef = useRef<HTMLSelectElement>(null);
  const uid = useId();
  const panelId = `${uid}-panel`;
  const titleId = `${uid}-title`;
  const fid = (name: string) => `${uid}-${name}`;

  useEffect(() => {
    if (open) firstFieldRef.current?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape") close();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setStatus({ kind: "saving" });
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(toPayload(new FormData(form))),
      });
      if (res.status === 201) {
        const body = (await res.json()) as { id: number };
        form.reset();
        setStatus({ kind: "ok", id: body.id });
        return;
      }
      setStatus({ kind: "error", message: messageFor(res.status, res.headers.get("retry-after")) });
    } catch {
      setStatus({ kind: "error", message: messageFor(0, null) });
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="oa-contribute-btn"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        Contribute
      </button>

      {open && (
        <section id={panelId} role="dialog" aria-labelledby={titleId} className="oa-contribute" onKeyDown={onKeyDown}>
          <div className="oa-t">Add to the archive</div>
          <h2 id={titleId}>Contribute an entry</h2>
          <p className="oa-hint">Submissions are reviewed before they appear on the graph.</p>

          <form onSubmit={onSubmit}>
            <label htmlFor={fid("category")}>Category</label>
            <select id={fid("category")} name="category" required ref={firstFieldRef} defaultValue="">
              <option value="" disabled>
                Choose a category
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <label htmlFor={fid("type")}>Type (optional)</label>
            <select id={fid("type")} name="type" defaultValue="">
              <option value="">Let the category decide</option>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <label htmlFor={fid("name")}>Name</label>
            <input id={fid("name")} name="name" required maxLength={LIMITS.name} autoComplete="off" />

            <label htmlFor={fid("where")}>Where</label>
            <input id={fid("where")} name="where" required maxLength={LIMITS.where} autoComplete="off" />

            <label htmlFor={fid("when")}>When (for example 1982/1997)</label>
            <input id={fid("when")} name="when" required maxLength={LIMITS.when} autoComplete="off" />

            <label htmlFor={fid("source")}>Source (a link or a citation)</label>
            <input id={fid("source")} name="source" required maxLength={LIMITS.source} autoComplete="off" />

            <label htmlFor={fid("contributorName")}>Your name (optional, shown publicly)</label>
            <input
              id={fid("contributorName")}
              name="contributorName"
              maxLength={LIMITS.contributorName}
              autoComplete="name"
            />

            <label htmlFor={fid("note")}>Note (optional)</label>
            <textarea id={fid("note")} name="note" maxLength={LIMITS.note} rows={3} />

            <div className="oa-actions">
              <button type="submit" disabled={status.kind === "saving"}>
                {status.kind === "saving" ? "Sending" : "Submit"}
              </button>
              <button type="button" onClick={close}>
                Close
              </button>
            </div>
          </form>

          <p role="status" aria-live="polite" className="oa-status">
            {status.kind === "ok" && `Thank you. Your submission is pending review (reference ${status.id}).`}
            {status.kind === "error" && status.message}
          </p>
        </section>
      )}
    </>
  );
}
