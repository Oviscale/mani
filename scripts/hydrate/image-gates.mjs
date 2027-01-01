// The image gates, kept in one file so the manifest builder and anything else that
// prepares an image entry apply the SAME rules. They were copied into a second
// script first; two copies of a licence map is two licence maps, and the one that
// is not read is the one that drifts.
const LICENCE = new Map([
  ["cc0", "cc0"], ["cc0 1.0", "cc0"],
  ["cc by 2.0", "cc-by-2.0"], ["cc-by-2.0", "cc-by-2.0"],
  ["cc by 3.0", "cc-by-3.0"], ["cc-by-3.0", "cc-by-3.0"],
  ["cc by 4.0", "cc-by-4.0"], ["cc-by-4.0", "cc-by-4.0"],
  ["cc by-sa 2.0", "cc-by-sa-2.0"], ["cc-by-sa-2.0", "cc-by-sa-2.0"],
  ["cc by-sa 3.0", "cc-by-sa-3.0"], ["cc-by-sa-3.0", "cc-by-sa-3.0"],
  ["cc by-sa 3.0 de", "cc-by-sa-3.0-de"], ["cc-by-sa-3.0-de", "cc-by-sa-3.0-de"],
  ["cc by-sa 4.0", "cc-by-sa-4.0"], ["cc-by-sa-4.0", "cc-by-sa-4.0"],
]);

// ---- the lead image ----

// Commons returns file titles with spaces; pageimages returns the same file with
// underscores, so keying on the underscored form matched nothing.
const normalise = (file) => String(file).replace(/_/g, " ").trim();
// The API appends its own campaign parameters to the file URL. They are tracking,
// not addressing, and they do not belong in a published record.
const cleanUrl = (url) => String(url).split("?")[0];

// Commons renders the "unknown author" template into BOTH the Artist and the Credit
// field, and the two are concatenated in the extracted text, so the credit reads
// "Unknown authorUnknown author". Ten picks in the first run carried that. A
// talk-page signature is not a credit either.
const SIGNATURE = /\(talk\)|\butc\b|user talk:|\[\[user/i;
// Commons descriptions arrive as rendered HTML text, so an ampersand in a title
// reaches the caption as "&amp;" and would be shown to a reader that way.
const ENTITIES = new Map([["&amp;", "&"], ["&lt;", "<"], ["&gt;", ">"], ["&quot;", '"'], ["&#039;", "'"], ["&apos;", "'"], ["&nbsp;", " "]]);
const decodeEntities = (text) => text.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#039);/g, (m) => ENTITIES.get(m) ?? m);
function creditOf(info) {
  const raw = (info.artist ?? info.credit ?? "").replace(/\s+/g, " ").trim();
  if (!raw) return null;
  if (SIGNATURE.test(raw)) return null;
  // Collapse an exactly doubled string: "Unknown authorUnknown author".
  const half = raw.length / 2;
  const deduped = Number.isInteger(half) && raw.slice(0, half) === raw.slice(half) ? raw.slice(0, half) : raw;
  return deduped;
}

// Commons descriptions are often multilingual, with each language introduced by its
// own name and a colon, and the extractor concatenates the lot. The node
// "suffragettes" was given "WSPU leaders Annie Kenney (left) and Christabel
// Pankhurst Esperanto: eo:Annie Kenney (maldekstre) kaj ... Espanol: es:Annie
// Kenney (izq.) ..." as its alt text. Only the English part is alt text.
const LANGUAGE = /\b(English|Nederlands|Deutsch|Espa(?:n|\u00f1)ol|Fran(?:c|\u00e7)ais|Italiano|Polski|Esperanto|Portugu(?:e|\u00ea)s|Catal(?:a|\u00e0)|Magyar|Svenska|Suomi|Norsk|Dansk|(?:\u0420\u0443\u0441\u0441\u043a\u0438\u0439)|(?:\u4e2d\u6587)|(?:\u65e5\u672c\u8a9e))\s*:\s*/g;
function englishPart(description) {
  LANGUAGE.lastIndex = 0;
  if (!LANGUAGE.test(description)) return description;
  const pieces = description.split(LANGUAGE);
  // split() with a capturing group interleaves [before, lang, text, lang, text...].
  for (let i = 1; i < pieces.length; i += 2) {
    if (pieces[i] === "English") return (pieces[i + 1] ?? "").trim();
  }
  return pieces[0].trim();
}

// A description in a script this page does not read is not alt text. The language
// filter only fires when Commons labels the language, and most records do not:
// david-silva and raheem-sterling carried Russian, colin-bell Dutch, pep-guardiola
// German, eric-cantona and george-best French, vincent-kompany Spanish. Script is
// detectable; Latin-script French is not, and that limit is recorded rather than
// papered over.
const NON_LATIN = /[\u0400-\u04ff\u0370-\u03ff\u0590-\u05ff\u0600-\u06ff\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/;

// Upload-tool boilerplate describes the UPLOAD, not the picture.
const BOILERPLATE = /uploaded a work by|upload wizard|this file was|transferred from|own work(?:,| by)? assumed|flickr\.com\/photos|^file:/i;

// An archive catalogue record is not a description of a picture. Viv Anderson's
// lead image carried "Collectie / Archief : Fotocollectie Anefo Reportage / Serie :
// [ onbekend ] Beschrijving : ..." - a field dump in Dutch. Three or more
// " : " field separators is a record, not a sentence.
const isCatalogueRecord = (text) => (text.match(/\s:\s/g) ?? []).length >= 3;

// Cutting at a fixed character count split 22 captions mid-word. A caption is cut
// at the last sentence end that fits, or failing that the last space, and an
// ellipsis says it was cut.
function trimTo(text, limit) {
  if (text.length <= limit) return text;
  const window = text.slice(0, limit);
  const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf("! "), window.lastIndexOf("? "));
  if (sentence > limit * 0.5) return window.slice(0, sentence + 1).trim();
  const space = window.lastIndexOf(" ");
  return `${window.slice(0, space > 0 ? space : limit).trim()}\u2026`;
}


// Markup that was never prose. The fourth wrong SHAPE this module recognises,
// after upload boilerplate, archive field dumps and the wrong script.
//
// Found on 1 January 2027 by opening the live page in real Chrome. Three images
// on manchester-town-hall had shipped with this as their alt text:
//   "TOWN HALL .mw-parser-output .messagebox{margin:4px 0;width:auto;..."
// A fetch-and-parse sweep of the same pages had called every gallery clean,
// because it counted images and never looked at what the alt said. A screen
// reader reads a stylesheet aloud.
//
// Braces are the reliable signal: a CSS rule, a wiki template and an inline
// style all carry them, and no description in this corpus does. The class-name
// test catches the case where the braces were already stripped elsewhere and
// only the selector survives.
const MARKUP = /[{}<>]|mw-parser-output|messagebox|\[\[|\]\]/;

/** A description that is markup, not a sentence. Empty is also not a sentence. */
function isMarkupNotProse(text) {
  if (typeof text !== "string") return true;
  const trimmed = text.trim();
  if (trimmed === "") return true;
  return MARKUP.test(trimmed);
}

/**
 * Salvage the prose in front of, or between, the markup.
 *
 * Most of these descriptions do hold a usable sentence; the live defect keeps
 * "TOWN HALL". Whether what survives is good enough is the caller's decision -
 * a two-word shout is not a caption - so this strips and does not judge.
 */
function stripWikitext(text) {
  if (typeof text !== "string") return "";
  return text
    // Template calls FIRST. Stripping single braces first left "{ }" behind from
    // "{{Information|x}}", and the unterminated-brace rule below then ate the
    // whole rest of the string - which turned a salvageable description into "".
    .replace(/\{\{[\s\S]*?\}\}/g, " ")
    // A CSS rule or an inline style, braces and all.
    .replace(/\{[^{}]*\}/g, " ")
    // A brace that never closes: only when no closing brace follows it.
    .replace(/\{[^}]*$/g, " ")
    // HTML tags.
    .replace(/<[^>]*>/g, " ")
    // Wiki links, keeping the label.
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    // Selectors whose braces have already gone. ".messagebox" survived the rule
    // above because its declaration block was stripped first, leaving the
    // selector as a bare word in the alt text.
    .replace(/(^|\s)\.[a-zA-Z][\w-]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export { LICENCE, normalise, creditOf, englishPart, decodeEntities, isCatalogueRecord, NON_LATIN, BOILERPLATE, trimTo, cleanUrl };
export { isMarkupNotProse, stripWikitext };
