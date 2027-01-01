// The numbered source list handed to the writer, and who each source is by.
//
// Lifted out of build-prose.mjs on 1 January 2027, when Edwin widened sourcing
// beyond Wikipedia to government, charity, news, academic and .org pages. Until
// then every source here was a Wikipedia page, so the publisher was a constant
// and the title had " - Wikipedia" appended to it. Against a Manchester City
// Council page or a BBC article that constant is a false attribution, printed in
// the reference block, which is the one place a reader goes to check a claim.
//
// The default is still Wikipedia, because the 227 sources already fetched carry
// no publisher field and must keep citing correctly.

/**
 * Build the numbered sources for one node.
 *
 * Source [1] is always the subject's own page; [2] onward are the pages it links
 * to, which is where the breadth in the "## Connections" section comes from. The
 * cap of 22 and the 200-character floor are unchanged: below that a page has no
 * sentence worth citing, and past 22 the prompt stops fitting a small model's
 * context.
 *
 * @param {{slug: string, resolvedTitle: string, articleUrl: string, extract: string, publisher?: string}} node
 * @param {{nodes: Record<string, {linked?: string[]}>, pages: Record<string, {title: string, url: string, extract?: string, publisher?: string}>}} state
 * @param {string} today ISO date, recorded as the access date on every source
 * @returns {Array<{kind: string, title: string, url: string, publisher: string, accessed: string, text: string}>}
 */
export function buildSources(node, state, today) {
  const entry = state.nodes?.[node.slug];
  const list = [source(node.resolvedTitle, node.articleUrl, node.extract, node.publisher, today)];
  for (const linkTitle of entry?.linked ?? []) {
    const page = state.pages?.[linkTitle];
    if (!page?.extract || page.extract.length < 200) continue;
    list.push(source(page.title, page.url, page.extract, page.publisher, today));
    if (list.length >= 22) break;
  }
  return list;
}

// " - Wikipedia" is appended ONLY for Wikipedia. A title is otherwise printed as
// the page itself gives it: "Moss Side Baptist Church", not
// "Moss Side Baptist Church - Manchester City Council", because a publisher
// already has its own field and repeating it in the title reads as part of the
// page's name.
function source(title, url, text, publisher, today) {
  const by = publisher ?? "Wikipedia";
  return {
    kind: "web",
    title: by === "Wikipedia" ? `${title} - Wikipedia` : title,
    url,
    publisher: by,
    accessed: today,
    text,
  };
}
