// Control rows for freeLicence() in find-images.mjs.
//
// The function is read out of the live file, not copied here, so this cannot
// pass against a stale duplicate. Same technique as control-depicts.mjs.
//
// Why it exists: Commons leaves the machine-readable License field empty on many
// files, so LicenseShortName is read as a second signal. The first version of that
// rule accepted a bare "Attribution", which reads like a free licence and is not
// one - on File:James Chadwick.jpg it stands in for US-government public domain,
// and on File:BernardLovell.jpg for a quoted email saying the pictures are
// "copyright free" and credit would be appreciated. Only a VERSIONED Creative
// Commons short name is accepted now. The inverse rows matter just as much: the
// second signal must not become a back door for public domain, which this site
// does not publish from the UK.
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("./find-images.mjs", import.meta.url), "utf8");
const grab = (re, what) => {
  const m = re.exec(src);
  if (!m) throw new Error(`control cannot find ${what} in find-images.mjs`);
  return m[0];
};
const freeLicence = new Function(
  `${grab(/const FREE = new Map\(\[[\s\S]*?\]\);/, "the FREE map")}
   ${grab(/const canonical = [\s\S]*?;\n/, "the canonicaliser")}
   ${grab(/function freeLicence\(meta\) \{[\s\S]*?\n\}/, "freeLicence")}
   return freeLicence;`,
)();

const MUST_PUBLISH = [
  ["a stated CC BY-SA 4.0 code", { licence: "cc-by-sa-4.0", licenceName: "CC BY-SA 4.0" }, "CC BY-SA 4.0"],
  ["CC BY 4.0 named only in the short name", { licence: "", licenceName: "CC BY 4.0" }, "CC BY 4.0"],
  ["CC BY-SA 3.0 named only in the short name", { licence: "", licenceName: "CC BY-SA 3.0" }, "CC BY-SA 3.0"],
  ["CC0 named only in the short name", { licence: "", licenceName: "CC0 1.0" }, "CC0"],
  ["the code wins when both are present", { licence: "cc-by-2.0", licenceName: "Attribution" }, "CC BY 2.0"],
  ["a versioned CC BY-SA 2.0 short name", { licence: "", licenceName: "CC BY-SA 2.0" }, "CC BY-SA 2.0"],
  ["padding around a free short name", { licence: "", licenceName: "  CC BY 4.0  " }, "CC BY 4.0"],
  ["CC0 1.0 is the same dedication as CC0", { licence: "", licenceName: "CC0 1.0 Universal" }, "CC0"],
];

const MUST_REFUSE = [
  ["a stated non-free code is not rescued by a free short name", { licence: "cc-by-nc-4.0", licenceName: "CC BY 4.0" }],
  ["fair use", { licence: "fair use", licenceName: "Fair use" }],
  ["no licence information at all", { licence: "", licenceName: "" }],
  ["an absent short name", { licence: "", licenceName: undefined }],
  ["a non-commercial short name", { licence: "", licenceName: "CC BY-NC 4.0" }],
  ["a no-derivatives short name", { licence: "", licenceName: "CC BY-ND 4.0" }],
  ["a bare GFDL", { licence: "", licenceName: "GFDL" }],
  ["a short name that merely mentions attribution", { licence: "", licenceName: "Attribution required, non-commercial" }],
  // File:James Chadwick.jpg and File:BernardLovell.jpg, verbatim from Commons. A
  // bare "Attribution" names no version, no URL and no terms; on these two files it
  // stands in for US-government public domain and for a quoted email respectively.
  ["a bare Attribution names no licence", { licence: "", licenceName: "Attribution" }],
  ["Attribution with trailing whitespace is still bare", { licence: "", licenceName: "  Attribution  " }],

  // ---- found by an adversarial review, all refused only since the rewrite ----
  // The IGO port is a separate licence with its own deed, and these are real
  // Commons short names on files whose License field is empty. Before the rewrite
  // the gate published them credited as plain CC BY-SA 3.0 and CC BY 3.0.
  ["the IGO port of CC BY-SA 3.0", { licence: "", licenceName: "CC BY-SA 3.0 igo" }],
  ["the IGO port of CC BY 3.0", { licence: "", licenceName: "CC BY 3.0 igo" }],
  ["a French jurisdiction port", { licence: "", licenceName: "CC BY-SA 3.0 fr" }],
  ["an Australian jurisdiction port", { licence: "", licenceName: "CC BY 3.0 au" }],
  ["a Japanese jurisdiction port", { licence: "", licenceName: "CC BY 2.1 jp" }],
  // The version matters: 2.5 is not on the allow-list and the two paths must agree
  // about that. Before the rewrite the code path refused it and the name path did not.
  ["CC BY 2.5 as a code", { licence: "cc-by-2.5", licenceName: "CC BY 2.5" }],
  ["CC BY 2.5 as a short name", { licence: "", licenceName: "CC BY 2.5" }],
  ["a non-commercial share-alike short name", { licence: "", licenceName: "CC BY-NC-SA 2.0" }],
  ["a non-commercial share-alike code", { licence: "cc-by-nc-sa-2.0", licenceName: "CC BY-NC-SA 2.0" }],
  ["a no-derivatives code", { licence: "cc-by-nd-4.0", licenceName: "CC BY-ND 4.0" }],
  // "Copyrighted free use" is the same class of free-text permission as Attribution.
  ["Copyrighted free use", { licence: "", licenceName: "Copyrighted free use" }],
  ["No restrictions, a public-domain class label", { licence: "", licenceName: "No restrictions" }],
  ["a versioned GFDL", { licence: "", licenceName: "GFDL 1.2" }],
  ["the Open Government Licence", { licence: "", licenceName: "OGL 3.0" }],
  // No end anchor was the defect that let the IGO ports through; trailing text of
  // any kind must not be ignored.
  ["trailing text after a free version", { licence: "", licenceName: "CC BY 4.0-NC (custom)" }],
  ["an invented version with trailing text", { licence: "", licenceName: "CC BY 9.9 anything at all" }],
  ["trailing text after CC0", { licence: "", licenceName: "CC0 but not really" }],

  // ---- public domain that is a statement about UNITED STATES law only ----
  // Free in the US, possibly still in copyright in the UK, so not republishable
  // here on the strength of the tag. Refused even though generic "pd" is accepted.
  // Public domain in every spelling, because the repository validator
  // (src/lib/content/media-manifest.ts) publishes CC licences only. A finder that
  // accepted these would hand the publisher candidates it is certain to refuse.
  ["generic public domain, by code", { licence: "pd", licenceName: "Public domain" }],
  ["generic public domain, by short name", { licence: "", licenceName: "Public domain" }],
  ["an expired copyright", { licence: "pd-old-70", licenceName: "PD-old-70" }],
  ["a photograph of an old painting", { licence: "pd-art", licenceName: "PD-Art" }],
  ["the public domain mark", { licence: "", licenceName: "PDM-owner" }],
  ["a US federal government work", { licence: "pd-usgov", licenceName: "PD-USGov" }],
  ["a NASA image", { licence: "pd-usgov-nasa", licenceName: "PD-USGov-NASA" }],
  ["a US military image", { licence: "pd-usgov-military", licenceName: "PD-USGov-Military" }],
  ["PD-US, which is a US-law claim", { licence: "pd-us", licenceName: "PD-US" }],
  ["a US copyright that was not renewed", { licence: "pd-us-not-renewed", licenceName: "PD-US-not renewed" }],
  ["the US 1923 cutoff", { licence: "pd-1923", licenceName: "PD-1923" }],
  ["a US-only basis named only in the short name", { licence: "", licenceName: "PD-USGov" }],
];

let fails = 0;
for (const [why, meta, want] of MUST_PUBLISH) {
  const got = freeLicence(meta);
  if (got !== want) { console.log(`FAIL publish  ${why}: wanted ${want}, got ${got}`); fails++; }
}
for (const [why, meta] of MUST_REFUSE) {
  const got = freeLicence(meta);
  if (got !== null) { console.log(`FAIL refuse   ${why}: published as ${got}`); fails++; }
}
console.log(`${MUST_PUBLISH.length} publish rows, ${MUST_REFUSE.length} refuse rows, ${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
