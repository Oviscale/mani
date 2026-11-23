# Mani Phase 2 design guide

## Design direction

Mani should feel like a calm editorial knowledge archive with a living graph:
centred, readable, spacious, and progressively detailed. The graph is
distinctive, but the accessible list and permanent content routes are the
primary navigation and indexing surface.

```text
┌─────────────────────────────────────────────────────────────┐
│ brand       Search the graph                 Contribute      │
├─────────────────────────────────────────────────────────────┤
│ breadcrumbs / category / result count                        │
│                                                             │
│  node title       summary and evidence                       │
│  type/category    relationships (collapsed)                   │
│                   books / media / history (collapsed)        │
│                                                             │
│ related nodes       source, licence, revision, review state  │
└─────────────────────────────────────────────────────────────┘
```

On small screens the right-hand information becomes an ordered stack. Dialogs
must not cover the search result, trap focus, or remove the close path.

## Component rules

- Use semantic `header`, `nav`, `main`, `section`, and `footer` landmarks.
- Keep graph and list views equivalent in meaning and route to the same node.
- Above the fold: title, type, summary, category, provenance state, and one
  primary action.
- Below the fold: relationships, evidence, authorship, media, revision history,
  and related nodes in independent disclosure groups.
- Keep the simple contribution path fast; advanced Markdown/media/bulk paths
  must show quarantine and review status.
- Use external or nonce-approved styles. Never weaken CSP with `unsafe-inline`.

## Visual QA matrix

| Viewport | States | Evidence |
|---|---|---|
| 390 CSS px | empty, populated, dialog, validation error, keyboard focus | screenshot, keyboard transcript, overflow and accessibility results |
| 768 CSS px | populated, node detail, filters, dialog | screenshot, route check, focus order, performance timing |
| 1440 CSS px | graph/list, node detail, media, bulk route | screenshot, layout bounds, link crawl, structured-data validation |

Each screenshot must identify the deployed commit, URL, viewport, state,
browser, timestamp, SHA-256, producer, and independent reviewer. A screenshot
from an offline fixture is labelled as such and is not live-site evidence.

## Design tokens example

```css
:root {
  --mm2-bg: #f7f7f4;
  --mm2-ink: #172027;
  --mm2-muted: #5b6870;
  --mm2-accent: #1d5f73;
  --mm2-focus: #d97706;
  --mm2-radius: 0.75rem;
  --mm2-shell: min(100% - 2rem, 76rem);
}

.shell {
  width: var(--mm2-shell);
  margin-inline: auto;
}

:focus-visible {
  outline: 3px solid var(--mm2-focus);
  outline-offset: 3px;
}
```

## Acceptance criteria

- No horizontal overflow or off-centre menu at the three required widths.
- Search, graph/list, filters, node detail, contribution, close, back, and
  error states are keyboard reachable with visible focus.
- Reduced-motion users receive a non-animated transition.
- Content, metadata, citations, and screenshots correspond to the same commit.
- The contribution dialog exposes labelled controls, `aria-expanded`, an
  accessible status region, Escape-to-close, and a visible review receipt.
- A reviewer can reach a permanent node URL without depending on the canvas.
