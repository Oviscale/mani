"use client";

import Link from "next/link";
import { useState } from "react";

type Relation = { label: string; slug: string; rel: string };

export default function RelatedEntries({ relations }: { relations: Relation[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? relations : relations.slice(0, 6);
  return (
    <>
      {relations.length === 0 ? <p>No published relationships yet.</p> : <>
        <ul className="oa-related-list">{visible.map((relation) => <li key={`${relation.slug}-${relation.rel}`}><span className="oa-related-kind">{relation.rel}</span><Link href={`/node/${encodeURIComponent(relation.slug)}`}>{relation.label}</Link></li>)}</ul>
        {relations.length > 6 && <button className="oa-expand-button" type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>{expanded ? "Show fewer relationships" : `Show ${relations.length - 6} more relationships`}</button>}
      </>}
    </>
  );
}
