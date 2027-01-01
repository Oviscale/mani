// Wikidata claims -> typed infobox rows. Pure: no network, no filesystem, no model.
//
// The claims are the `wbgetentities` shape; labels for referenced items are the
// caller's. Where a statement cannot be rendered faithfully it is skipped: a
// missing row is better than one saying more than the source does.
import { FACT_FIELDS_BY_TYPE, validateFacts } from "../../src/lib/content/node-facts.ts";

/** type -> field label -> the properties it is read from. */
export const FACT_PROPERTIES = {
  place: {
    Founded: ["P571"], Population: ["P1082"], Area: ["P2046"], "Local authority": ["P131"],
    "Postcode district": ["P281"], "Grid reference": ["P613"], "Listed status": ["P1435"],
  },
  person: {
    Born: ["P569"], Died: ["P570"], Birthplace: ["P19"], "Known for": ["P800"], Occupation: ["P106"],
    Active: ["P2031", "P2032"], Affiliation: ["P108", "P1416", "P463", "P54"],
  },
  org: {
    Founded: ["P571"], Dissolved: ["P576"], Type: ["P31"], Headquarters: ["P159"], Founder: ["P112"],
    Sector: ["P452"], Successor: ["P1366"],
  },
  music: {
    Formed: ["P571"], Disbanded: ["P576"], Genre: ["P136"], Origin: ["P740"], Members: ["P527"],
    Label: ["P264"], "Notable release": ["P800"],
  },
  work: {
    Published: ["P577"], Author: ["P50"], Form: ["P7937"], Publisher: ["P123"], Subject: ["P921"],
    "Held at": ["P195", "P276"],
  },
  event: { Date: ["P585", "P580", "P582"], Location: ["P276"], Participants: ["P710"], Casualties: ["P1120", "P1339"] },
  media: {
    Created: ["P571"], Creator: ["P170"], Medium: ["P186"], "Held at": ["P195", "P276"],
    Rights: ["P6216"], "Accession number": ["P217"],
  },
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MAX_ITEMS = 8;
const MAX_VALUE = 200;
/** P131 is any containing area (a ward, a county); only these are local authorities. */
const GM_AUTHORITY = /^(?:(?:City|Metropolitan Borough) of )?(?:Manchester|Salford|Trafford|Stockport|Tameside|Oldham|Rochdale|Bury|Bolton|Wigan)$/;
/** Fields whose ended statements (P582) are no longer true today. */
const CURRENT_ONLY = new Set(["Local authority", "Headquarters"]);

/** Best-rank statements with a value: preferred if any, never deprecated, never "circa". */
function best(claims, pid) {
  const usable = (claims?.[pid] ?? []).filter(
    (s) => s.rank !== "deprecated" && s.mainsnak?.datavalue && !s.qualifiers?.P1480,
  );
  const preferred = usable.filter((s) => s.rank === "preferred");
  return preferred.length ? preferred : usable;
}

/** { year, month, day, precision } or null. Nothing finer than `precision` is read. */
function parseTime(datavalue) {
  const { time, precision } = datavalue?.value ?? {};
  const m = /^\+(\d{4})-(\d\d)-(\d\d)T/.exec(time ?? "");
  if (!m || !(precision >= 9)) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (precision >= 10 && (month < 1 || month > 12)) return null;
  if (precision >= 11 && (day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate())) return null;
  return { year, month, day, precision };
}

function formatTime(datavalue) {
  const t = parseTime(datavalue);
  if (!t) return null;
  if (t.precision === 9) return String(t.year);
  const monthYear = `${MONTHS[t.month - 1]} ${t.year}`;
  return t.precision === 10 ? monthYear : `${t.day} ${monthYear}`;
}

/** The value if every statement renders to the same text, else null. */
function agreed(values) {
  const distinct = [...new Set(values.filter(Boolean))];
  return distinct.length === 1 ? distinct[0] : null;
}

const dateOf = (claims, pid) => agreed(best(claims, pid).map((s) => formatTime(s.mainsnak.datavalue)));

function labelFor(labels, id) {
  if (!id || !Object.hasOwn(labels, id)) return null;
  const label = String(labels[id] ?? "").trim();
  if (!label || /^Q\d+$/.test(label)) return null;
  // The infobox's own rules, per name, so one bad name cannot reject a whole list.
  return validateFacts([{ label: "x", value: label }]).facts.length ? label : null;
}

/** Whole names only, in claim order, up to the item and length limits. */
function joinWhole(names) {
  let out = "";
  for (const name of [...new Set(names)].slice(0, MAX_ITEMS)) {
    const next = out ? `${out}, ${name}` : name;
    if (next.length > MAX_VALUE) break;
    out = next;
  }
  return out || null;
}

/** "+1234567" -> "1,234,567", with the unit's label when there is one. */
function formatQuantity(datavalue, labels, needsUnit) {
  const { amount, unit } = datavalue?.value ?? {};
  const m = /^\+?(-?\d+)(\.\d+)?$/.exec(amount ?? "");
  if (!m) return null;
  const number = m[1].replace(/\B(?=(\d{3})+$)/g, ",") + (m[2] ?? "");
  const unitLabel = labelFor(labels, String(unit).split("/").pop());
  if (unitLabel) return `${number} ${unitLabel}`;
  return needsUnit ? null : number;
}

/** Statements about the whole entity, not a part of it (P518). */
const whole = (claims, pid) => best(claims, pid).filter((s) => !s.qualifiers?.P518);

/** The latest-dated figure; undated figures count only when they all agree. */
function population(claims, labels) {
  const figures = whole(claims, "P1082").map((s) => {
    const t = parseTime(s.qualifiers?.P585?.[0]?.datavalue);
    const pad = (n) => String(n).padStart(2, "0");
    return {
      value: formatQuantity(s.mainsnak.datavalue, labels, false),
      at: t ? `${t.year}-${pad(t.month)}-${pad(t.day)}` : null,
      asOf: t && t.precision >= 11 ? `${t.year}-${pad(t.month)}-${pad(t.day)}` : null,
    };
  });
  const latest = figures.filter((f) => f.at && f.value).sort((a, b) => b.at.localeCompare(a.at))[0];
  return latest ?? { value: agreed(figures.map((f) => f.value)), asOf: null };
}

function active(claims) {
  // A working life reads in years, whatever finer date is held.
  const year = (pid) => agreed(best(claims, pid).map((s) => parseTime(s.mainsnak.datavalue)?.year));
  const from = year("P2031");
  const to = year("P2032");
  if (from && to) return `${from} to ${to}`;
  if (from) return `from ${from}`;
  return to ? `until ${to}` : null;
}

function eventDate(claims) {
  const point = dateOf(claims, "P585");
  if (point) return point;
  const start = dateOf(claims, "P580");
  const end = dateOf(claims, "P582");
  return start && end && start !== end ? `${start} to ${end}` : start;
}

function casualties(claims, labels) {
  const count = (pid, one, many) => {
    const n = agreed(whole(claims, pid).map((s) => formatQuantity(s.mainsnak.datavalue, labels, false)));
    return n ? `${n} ${n === "1" ? one : many}` : null;
  };
  return [count("P1120", "death", "deaths"), count("P1339", "injured", "injured")].filter(Boolean).join(", ") || null;
}

/** Any field not handled by name: read by the datatype of its statements. */
function generic(claims, labels, field, pids) {
  const statements = pids
    .flatMap((pid) => best(claims, pid))
    .filter((s) => !(CURRENT_ONLY.has(field) && s.qualifiers?.P582));
  const datatype = statements[0]?.mainsnak.datatype;
  if (datatype === "time") return agreed(statements.map((s) => formatTime(s.mainsnak.datavalue)));
  const names = statements.map((s) => {
    const { type, value } = s.mainsnak.datavalue;
    if (type === "wikibase-entityid") return labelFor(labels, value?.id);
    return type === "string" ? labelFor({ Q0: value }, "Q0") : null;
  }).filter(Boolean);
  if (field === "Local authority") return joinWhole(names.filter((n) => GM_AUTHORITY.test(n)));
  if (field === "Postcode district") {
    // The outward code only; a bare area such as "M" is not a district.
    return joinWhole(names.map((n) => n.split(/\s+/)[0]).filter((n) => /^[A-Z]{1,2}\d[A-Z\d]?$/.test(n)));
  }
  return joinWhole(names);
}

function read(claims, labels, field, pids) {
  if (field === "Population") return population(claims, labels);
  if (field === "Area") return { value: agreed(whole(claims, "P2046").map((s) => formatQuantity(s.mainsnak.datavalue, labels, true))) };
  if (field === "Active") return { value: active(claims) };
  if (field === "Date") return { value: eventDate(claims) };
  if (field === "Casualties") return { value: casualties(claims, labels) };
  return { value: generic(claims, labels, field, pids) };
}

/** Rows in the vocabulary order of `entityType`; none for an unknown type or a bad QID. */
export function factsFor(claims, labels, entityType, qid) {
  if (!Object.hasOwn(FACT_PROPERTIES, entityType) || !/^Q[1-9]\d*$/.test(qid ?? "")) return [];
  const fields = FACT_PROPERTIES[entityType];
  const rows = [];
  for (const label of FACT_FIELDS_BY_TYPE[entityType]) {
    if (!Object.hasOwn(fields, label)) continue;
    const { value, asOf = null } = read(claims, labels ?? {}, label, fields[label]);
    if (!value) continue;
    const row = { label, value, as_of: asOf, source_url: `https://www.wikidata.org/wiki/${qid}` };
    if (validateFacts([row]).facts.length) rows.push(row);
  }
  return rows;
}
