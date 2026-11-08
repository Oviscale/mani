"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CATEGORIES, LIMITS, TYPES } from "@/lib/http/validation";

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "ok" }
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
  const refocusRef = useRef(false);
  const uid = useId();
  const panelId = `${uid}-panel`;
  const titleId = `${uid}-title`;
  const fid = (name: string) => `${uid}-${name}`;

  useEffect(() => {
    if (open) firstFieldRef.current?.focus();
  }, [open]);

  // "Add another" remounts the form, so focus the Category field once it exists again.
  useEffect(() => {
    if (open && status.kind === "idle" && refocusRef.current) {
      refocusRef.current = false;
      firstFieldRef.current?.focus();
    }
  }, [open, status.kind]);

  function close() {
    setOpen(false);
    setStatus({ kind: "idle" });
    buttonRef.current?.focus();
  }

  function addAnother() {
    refocusRef.current = true;
    setStatus({ kind: "idle" });
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    // Dismissing an open native select should not close the whole panel.
    if (e.target instanceof HTMLSelectElement) return;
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
        setStatus({ kind: "ok" });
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
          <h2 id={titleId}>Add to the graph</h2>
          <p className="oa-hint">Reviewed before it appears.</p>

          {status.kind === "ok" ? (
            <div className="oa-done">
              <p role="status" aria-live="polite" className="oa-status" data-kind="ok">
                Thanks — your submission is in the queue for review.
              </p>
              <div className="oa-actions">
                <button type="button" onClick={addAnother}>
                  Add another
                </button>
                <button type="button" onClick={close}>
                  Close
                </button>
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={onSubmit} aria-busy={status.kind === "saving"}>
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

                <label htmlFor={fid("when")}>When (a year, or a range such as 1982–1997)</label>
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
                    {status.kind === "saving" ? "Sending…" : "Submit"}
                  </button>
                  <button type="button" onClick={close}>
                    Close
                  </button>
                </div>
              </form>

              <p role="status" aria-live="polite" className="oa-status" data-kind={status.kind === "error" ? "error" : undefined}>
                {status.kind === "error" && status.message}
              </p>
            </>
          )}
        </section>
      )}
    </>
  );
}
