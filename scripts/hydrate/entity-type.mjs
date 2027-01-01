// Which of the four infobox vocabularies an entity takes, read from its own
// Wikidata "instance of" (P31) claims rather than from Mani's category.
//
// Mani's categories are editorial ("Why You Love Manchester", "Owt Else") and do
// not say what kind of thing a row is, so they cannot choose a fact vocabulary.
// P31 does. An entity whose P31 is not in the table below gets NO facts, which
// is the safe answer: a wrong vocabulary prints a birth date for a building.

/** P31 item ids, grouped by the fact vocabulary they take. */
export const TYPE_BY_P31 = new Map([
  // person
  ["Q5", "person"],
  // place - settlements, areas and the built environment
  ["Q515", "place"], ["Q3957", "place"], ["Q486972", "place"], ["Q532", "place"],
  ["Q1549591", "place"], ["Q1093829", "place"], ["Q41176", "place"], ["Q811979", "place"],
  ["Q811704", "place"], ["Q12280", "place"], ["Q33506", "place"], ["Q22698", "place"],
  ["Q23413", "place"], ["Q16970", "place"], ["Q44782", "place"], ["Q483110", "place"],
  ["Q1248784", "place"], ["Q55488", "place"], ["Q17350442", "place"], ["Q24354", "place"],
  ["Q1021645", "place"], ["Q2143825", "place"], ["Q3914", "place"], ["Q9842", "place"],
  ["Q159719", "place"], ["Q1244442", "place"], ["Q185187", "place"], ["Q1107656", "place"],
  ["Q3947", "place"], ["Q2065736", "place"], ["Q57660343", "place"], ["Q4989906", "place"],
  ["Q12323", "place"], ["Q1066984", "place"], ["Q19844914", "place"],
  // Resolved from this corpus on 2027-01-01, each label read from Wikidata:
  // canal, skyscraper, multi-purpose stadium, music venue, inner suburb, civil
  // parish, association football venue, destroyed building or structure,
  // unparished area, mill building.
  ["Q12284", "place"], ["Q11303", "place"], ["Q1049757", "place"], ["Q8719053", "place"],
  ["Q6035676", "place"], ["Q1115575", "place"], ["Q1154710", "place"], ["Q19860854", "place"],
  ["Q7897276", "place"], ["Q56822897", "place"],
  // org - companies, clubs, institutions, bands and public bodies
  ["Q43229", "org"], ["Q4830453", "org"], ["Q783794", "org"], ["Q6881511", "org"],
  ["Q3918", "org"], ["Q875538", "org"], ["Q902104", "org"], ["Q476028", "org"],
  ["Q847017", "org"], ["Q215380", "org"], ["Q5741069", "org"], ["Q7278", "org"],
  ["Q163740", "org"], ["Q31855", "org"], ["Q1530022", "org"], ["Q4438121", "org"],
  ["Q48204", "org"], ["Q157031", "org"], ["Q1058914", "org"], ["Q9826", "org"],
  ["Q3914262", "org"], ["Q2085381", "org"], ["Q41298", "org"], ["Q1616075", "org"],
  ["Q11032", "org"], ["Q1002697", "org"], ["Q17084016", "org"],
  // consumer cooperative, supermarket chain.
  ["Q614084", "org"], ["Q18043413", "org"],
  // event
  ["Q1656682", "event"], ["Q1190554", "event"], ["Q198", "event"], ["Q124757", "event"],
  ["Q273120", "event"], ["Q175331", "event"], ["Q3001412", "event"], ["Q132241", "event"],
  ["Q464980", "event"], ["Q18608583", "event"], ["Q2334719", "event"],
]);

/** The ids a claim set declares for P31, in order. */
export function instanceIds(claims) {
  const rows = claims?.P31;
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const row of rows) {
    const id = row?.mainsnak?.datavalue?.value?.id;
    if (typeof id === "string" && /^Q[1-9]\d*$/.test(id)) out.push(id);
  }
  return out;
}

/**
 * The fact vocabulary this entity takes, or null when its P31 is not in the
 * table. The FIRST recognised id wins, because Wikidata lists the primary
 * instance-of first and a person can also be "instance of: fictional character".
 */
export function entityTypeOf(claims) {
  for (const id of instanceIds(claims)) {
    const type = TYPE_BY_P31.get(id);
    if (type) return type;
  }
  return null;
}
