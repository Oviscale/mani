// Which image routes may publish, and which may only suggest.
//
// The Commons filename-search route cannot establish identity. Measured on
// 1 January 2027 over the 66 published entries with no image: it returned 15
// matches and, read one by one against the subject, about ten depict a different
// entity that merely shares words. "Ada Phillips", a Moss Side activist, matched
// "Dr. John & Elaine Phillips House NRHP 100004672 Ada County, ID". "Moss Side
// Baptist Church" matched "Page Moss Lane Baptist Church", in Liverpool. "Keith
// Stephens" matched a photograph of Stephen Curry. depicts() accepted them all
// because it asks only whether the label's words appear SOMEWHERE in the filename
// and description, in any roles.
//
// Requiring the label as a contiguous phrase keeps 4 of 15 and still admits
// "Roots Festival" matching "Goderich Celtic Roots Festival", in Ontario.
// Requiring a phrase AND a place word from the subject's location keeps 0 of 15.
// There is no filename rule that separates the right image from the wrong one,
// because a filename does not carry identity.
//
// Two model families of different makers were asked the question directly and
// both answered the same way - suggest to an editor, never publish - so the route
// suggests. The evidence indicts this route alone: of the 15, 14 came from
// "commons search". Wikidata P18, the article's lead, an article image and a
// Commons category are an editor's decision about THIS subject, and they produced
// the images already live.
export const SUGGEST_ONLY = ["commons search"];

export const PUBLISHABLE = [
  "wikidata P18",
  "article lead",
  "article image",
  "commons category",
  // Proximity, not identity - but it is not implicated by the measurement above
  // and has produced live images. Listed explicitly rather than allowed by
  // default, so a route added later has to be considered.
  "geotagged nearby",
];

// An unknown route does not publish: a route added later is a decision to take,
// not one to inherit.
export const publishableRoute = (route, allowSearchRoute = false) =>
  PUBLISHABLE.includes(route) || (allowSearchRoute && SUGGEST_ONLY.includes(route));
