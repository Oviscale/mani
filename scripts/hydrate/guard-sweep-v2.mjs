// Every way the adversarial sweep removed or loosened the guard, re-aimed at the
// shape it has now. Each mutation runs the WHOLE unit suite. A mutation that
// survives means the suite does not hold the behaviour it claims to.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, copyFileSync, rmSync, existsSync } from "node:fs";

const REPO = process.cwd();
const F = {
  write: `${REPO}/src/lib/content/hydrate-write.ts`,
  guard: `${REPO}/src/lib/content/hydrate-overwrite.ts`,
  text: `${REPO}/scripts/hydrate-text.mjs`,
  image: `${REPO}/scripts/hydrate-image.ts`,
};
const original = Object.fromEntries(Object.entries(F).map(([k, p]) => [k, readFileSync(p, "utf8")]));
for (const [, p] of Object.entries(F)) copyFileSync(p, `${p}.bak`);

const M = [
  ["G1  text guard made unreachable", "write", "  const held = heldRes.rows[0];\n  if (held) {\n    const verdict = textWriteVerdict(", "  const held = heldRes.rows[0];\n  if (held && false) {\n    const verdict = textWriteVerdict("],
  ["G8  image guard made unreachable", "write", "  const held = heldRes.rows[0];\n  let replaced: string | null = null;\n  if (held) {", "  const held = heldRes.rows[0];\n  let replaced: string | null = null;\n  if (held && false) {"],
  ["G2  text verdict replaced by a constant", "write", "    const verdict = textWriteVerdict(", "    const verdict: { write: true; reason: null } = { write: true, reason: null }; const unused = textWriteVerdict("],
  ["G3  text refusal falls through to the write", "write", "    if (!verdict.write && !opts.replace) return LEFT(verdict.reason);\n    if (!verdict.write) {", "    if (false) return LEFT(verdict.reason);\n    if (!verdict.write && false) {"],
  ["G11 image refusal falls through to the write", "write", "    if (!verdict.write && !opts.replace) return LEFT(verdict.reason);\n    if (!verdict.write) replaced = verdict.reason;", "    if (false) return LEFT(verdict.reason);\n    if (!verdict.write) replaced = verdict.reason;"],
  ["G4  replace hard-coded on", "write", "export async function writeTextRow(client: WriteClient, row: TextRow, opts: { replace?: boolean } = {}): Promise<Outcome> {", "export async function writeTextRow(client: WriteClient, row: TextRow, opts: { replace?: boolean } = {}): Promise<Outcome> {\n  opts = { replace: true };"],
  ["G5  candidate passed where the held row belongs", "write", "      { summary: (held.summary ?? null) as string | null, references: held.references_json },", "      { summary: row.summary, references: row.refs },"],
  ["G6  verdict import stubbed out", "write", 'import { imageWriteVerdict, textWriteVerdict } from "./hydrate-overwrite.ts";', 'import { imageWriteVerdict as _i, textWriteVerdict as _t } from "./hydrate-overwrite.ts";\nconst textWriteVerdict = (): { write: true; reason: null } => ({ write: true, reason: null });\nconst imageWriteVerdict = (): { write: true; reason: null } => ({ write: true, reason: null });\nvoid _i; void _t;'],
  ["G7  held row read with the wrong parameter", "write", "  const heldRes = await client.query(HELD_TEXT_SQL, [row.slug]);", '  const heldRes = await client.query(HELD_TEXT_SQL, [""]);'],
  ["G9  image verdict given an empty held row", "write", "        media_url: (held.media_url ?? null) as string | null,", "        media_url: null as string | null,"],
  ["G10 candidate url replaced by the held one", "write", "      { url: row.url },", "      { url: (held.media_url ?? row.url) as string },"],
  ["U1  summary slack of 100 characters", "guard", "  if (had > now) return refuse", "  if (had > now + 100) return refuse"],
  ["U2  summary slack of 20 per cent", "guard", "  if (had > now) return refuse", "  if (had > now * 1.2) return refuse"],
  ["U3  reference slack of one", "guard", "  if (hadRefs > nowRefs) {", "  if (hadRefs > nowRefs + 1) {"],
  ["U4  gallery floor raised", "guard", "  if (gallery > 1) return refuse", "  if (gallery > 2) return refuse"],
  ["U5  approved only protects with a gallery", "guard", 'if ((existing.media_state ?? "").trim().toLowerCase() === "approved") return refuse', 'if ((existing.media_state ?? "").trim().toLowerCase() === "approved" && gallery > 0) return refuse'],
  ["U7  same image compared by file name", "guard", "  if (held === candidate.url.trim()) return WRITE;", '  if (held.split("/").pop() === candidate.url.trim().split("/").pop()) return WRITE;'],
  ["U8  JSON-string arrays treated as absent again", "guard", '  if (typeof value === "string") {', "  if (false) {"],
  ["S1  script writes its own update again", "text", "    const { outcome, reason } = await writeTextRow(client,", '    await client.query("update entities set summary = $2 where slug = $1", [p.slug, p.summary]);\n    const { outcome, reason } = await writeTextRow(client,'],
  ["S2  image script stops calling the guard", "image", "      const { outcome, reason } = await writeImageRow(client, {", "      const { outcome, reason } = await ((c, r) => Promise.resolve({ outcome: \"updated\", reason: null }))(client, {"],
];

let survived = 0;
for (const [name, key, from, to] of M) {
  if (!original[key].includes(from)) { console.log(`STALE     ${name}`); survived += 1; continue; }
  writeFileSync(F[key], original[key].replace(from, to), "utf8");
  let ok = true;
  let detail = "";
  try {
    execFileSync("npx", ["vitest", "run", "--silent"], { encoding: "utf8", cwd: REPO, shell: true, stdio: ["ignore", "pipe", "pipe"], timeout: 300_000 });
  } catch (e) { ok = false; detail = `${e.stdout ?? ""}`.match(/Tests {2}.*/)?.[0] ?? "suite failed"; }
  writeFileSync(F[key], original[key], "utf8");
  if (ok) { survived += 1; console.log(`SURVIVED  ${name}`); } else console.log(`KILLED    ${name}   ${detail.trim()}`);
}
for (const p of Object.values(F)) { if (existsSync(`${p}.bak`)) rmSync(`${p}.bak`); }
console.log(`\n${M.length - survived} of ${M.length} mutations killed`);
if (survived) process.exitCode = 1;
