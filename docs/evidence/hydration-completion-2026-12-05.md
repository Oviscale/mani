# Mani hydration + expansion — build & QA log (2026-12-05)

For independent review (Codex). Every check here has captured evidence in this file
or in the decision_ledger. No claim of "done" without output.

## Starting state (verified via DB)
- 120 published entities; 120 with summary+references (hydrated_at set); 0 thin/no-summary.
- 61 had **no reviewed image** → rendered the honest "No image yet" state.
  (e.g. elouise-edwards: full 882-char cited summary, 5 relationships, but no image →
  this is what read as "not hydrated".)

## Part 1 — images for existing imageless nodes
Method: Commons search API → pick by title match + free licence → fetch imageinfo
(canonical upload.wikimedia.org URL, sha1, licence, author) → validate through the
SAME media-manifest validator (`src/lib/content/media-manifest.ts`) → image-only
UPDATE via new `scripts/hydrate-image.ts` (does NOT touch summary/references) →
append to decision_ledger (actor mani:hydrate). Manifest: `data/manifests/images-batch-01.json`.

13 images applied (validator-approved 13/13). Subjects: Chetham's Library, Heaton Park,
John Rylands Library, Manchester Cathedral, Manchester Central, Manchester Central
Library, Manchester Piccadilly station, Bridgewater Hall, Emmeline Pankhurst (PD 1913),
Christabel Pankhurst (PD 1912), Rochdale Pioneers (Toad Lane museum), Olive Morris
(commemorative plaque), 1945 Pan-African Congress plaque.

Licences: pd / cc0 (no attribution needed), cc-by-2.0/3.0/4.0, cc-by-sa-2.0/3.0/4.0
(author attribution captured from Commons extmetadata.Artist, HTML-stripped).

No free image found → left as honest empty state (NOT fabricated): Tom Kilburn,
Freddie (F.C.) Williams, Ferranti Mark 1, Niamos Centre, Kath Locke Centre, Windrush
Millennium Centre, dialect-word nodes, book-cover nodes.

### Browser QA (real Chrome, live https://mani-omega-nine.vercel.app)
All 13 hero images load with naturalWidth > 0 (BROKEN: 0). Captions match subject.
naturalWidths: Chetham's 5184, Heaton 5184, Rylands 1280, Cathedral 3298, Central 6048,
Central Library 5183, Piccadilly 3790, Bridgewater 8570, Emmeline 3125, Christabel 2083,
Rochdale 3072, Olive Morris plaque 3000, 1945 plaque 1024.
Result: images now 74/120.

## Part 2 — up to 100 new Black & Asian Manchester nodes (in progress)
Research by 3 independent subagents (no shared sources, per research contract). Every
candidate carries source URL(s) + verbatim quote(s) + Commons image availability.
Summaries drafted by free-tier LLMs (Groq/Mistral/Ollama) strictly from the sourced
facts, then spot-checked against the quotes. Full candidate register + per-node source
appended below as the build proceeds.

## Part 2 register — new Black & Asian Manchester nodes (60)

All created 2026-12-05, community tag black-asian-manchester-2026-12, origin expansion-2026-12. Summaries drafted by Groq (openai/gpt-oss-120b, free tier) strictly from researched facts, trimmed for grounding, then applied. Each row: slug | category | type | image? | source.

- `david-olusoga` | Academia | person | img:yes | https://en.wikipedia.org/wiki/David_Olusoga
- `w-arthur-lewis` | Academia | person | img:no | https://en.wikipedia.org/wiki/W._Arthur_Lewis
- `asia-triennial-manchester` | Art | event | img:no | https://www.mmu.ac.uk/research/projects/asia-triennial-manchester
- `chila-kumari-burman` | Art | person | img:yes | https://en.wikipedia.org/wiki/Chila_Kumari_Burman
- `hetain-patel` | Art | person | img:no | https://en.wikipedia.org/wiki/Hetain_Patel
- `esea-contemporary` | Art | org | img:no | https://en.wikipedia.org/wiki/Esea_contemporary
- `kayo-chingonyi` | Books | person | img:no | https://en.wikipedia.org/wiki/Kayo_Chingonyi
- `lemn-sissay` | Books | person | img:yes | https://en.wikipedia.org/wiki/Lemn_Sissay
- `nadeem-aslam` | Books | person | img:no | https://en.wikipedia.org/wiki/Nadeem_Aslam
- `robert-rose` | Books | person | img:no | https://library.chethams.com/?p=4874
- `ananna` | Community Groups | org | img:no | https://southasianbritain.org/organizations/ananna/
- `baps-shri-swaminarayan-mandir-ashton` | Community Groups | org | img:no | https://www.itv.com/news/granada/2021-10-17/blessings-for-new-hindu-temple-in-greater-manchester
- `gita-bhavan-hindu-temple` | Community Groups | org | img:no | https://gitabhavan.co.uk/about
- `greater-manchester-bangladesh-association` | Community Groups | org | img:no | https://register-of-charities.charitycommission.gov.uk/en/charity-search/-/charity-details/519386/full-print
- `moss-side-baptist-church` | Community Groups | org | img:no | https://www.baptist.org.uk/Articles/370744/From_Moss_Side.aspx
- `radha-krishna-mandir` | Community Groups | org | img:no | https://register-of-charities.charitycommission.gov.uk/en/charity-search/-/charity-details/518092/full-print
- `shree-swaminarayan-mandir-oldham` | Community Groups | org | img:no | https://www.heritageopendays.org.uk/submission-event/shree-swaminarayan-mandir-oldham-open-morning.html
- `sikh-family-history-project` | Community Groups | org | img:no | https://www.manchester.gov.uk/online-directories/libraries-directories/archives-and-local-history-directories/migration-and-ethnic-history/view-all-records/south-asian
- `afshan-azad` | Film | person | img:yes | https://en.wikipedia.org/wiki/Afshan_Azad
- `ayub-khan-din` | Film | person | img:no | https://en.wikipedia.org/wiki/Ayub_Khan-Din
- `judi-shekoni` | Film | person | img:yes | https://en.wikipedia.org/wiki/Judi_Shekoni
- `marsha-thomason` | Film | person | img:yes | https://en.wikipedia.org/wiki/Marsha_Thomason
- `naomi-yang` | Film | person | img:no | https://en.wikipedia.org/wiki/Naomi_Yang_(actress)
- `qasim-akhtar` | Film | person | img:no | https://en.wikipedia.org/wiki/Qasim_Akhtar
- `reece-noi` | Film | person | img:no | https://en.wikipedia.org/wiki/Reece_Noi
- `roxy-shahidi` | Film | person | img:no | https://en.wikipedia.org/wiki/Roxy_Shahidi
- `shobna-gulati` | Film | person | img:yes | https://en.wikipedia.org/wiki/Shobna_Gulati
- `wunmi-mosaku` | Film | person | img:yes | https://en.wikipedia.org/wiki/Wunmi_Mosaku
- `curry-mile` | Food & Drink | place | img:yes | https://en.wikipedia.org/wiki/Curry_Mile
- `dwight-yorke` | Football | person | img:yes | https://en.wikipedia.org/wiki/Dwight_Yorke
- `kolo-toure` | Football | person | img:yes | https://en.wikipedia.org/wiki/Kolo_Tour%C3%A9
- `marcus-rashford` | Football | person | img:yes | https://en.wikipedia.org/wiki/Marcus_Rashford
- `patrice-evra` | Football | person | img:yes | https://en.wikipedia.org/wiki/Patrice_Evra
- `raheem-sterling` | Football | person | img:yes | https://en.wikipedia.org/wiki/Raheem_Sterling
- `shaun-goater` | Football | person | img:yes | https://en.wikipedia.org/wiki/Shaun_Goater
- `tosin-adarabioyo` | Football | person | img:no | https://en.wikipedia.org/wiki/Tosin_Adarabioyo
- `viv-anderson` | Football | person | img:yes | https://en.wikipedia.org/wiki/Viv_Anderson
- `yaya-toure` | Football | person | img:yes | https://en.wikipedia.org/wiki/Yaya_Tour%C3%A9
- `granville-edwards` | Music | person | img:no | https://windrush75.com/granville-edwards
- `sylvia-tella` | Music | person | img:no | https://en.wikipedia.org/wiki/Sylvia_Tella
- `manchester-mega-mela` | Owt Else | event | img:no | https://www.creativetourist.com/event/manchester-mega-mela
- `abdul-malik-bakht` | Political & Community Leaders | person | img:no | https://www.racearchive.org.uk/?p=5740
- `anwar-ditta` | Political & Community Leaders | person | img:no | https://en.wikipedia.org/wiki/Anwar_Ditta
- `beresford-edwards` | Political & Community Leaders | person | img:no | https://artsandculture.google.com/story/lwVhfeZPUHegug
- `edward-theophilus-nelson` | Political & Community Leaders | person | img:yes | https://en.wikipedia.org/wiki/Edward_Theophilus_Nelson
- `gyani-sundar-singh-sagar` | Political & Community Leaders | person | img:no | https://en.wikipedia.org/wiki/Gyani_Sundar_Singh_Sagar
- `keith-stephens` | Political & Community Leaders | person | img:no | https://www.itv.com/news/granada/2023-10-30/member-of-the-windrush-generation-has-blue-plaque-unveiled-in-his-honour
- `yomi-mambu` | Political & Community Leaders | person | img:no | https://www.racearchive.org.uk/yomi-mambu-manchesters-first-black-lord-mayor/
- `abigail-irozuru` | Sport | person | img:yes | https://en.wikipedia.org/wiki/Abigail_Irozuru
- `alan-tottoh` | Sport | person | img:no | https://en.wikipedia.org/wiki/Alan_Tottoh
- `eric-noi` | Sport | person | img:no | https://en.wikipedia.org/wiki/Eric_Noi
- `haseeb-hameed` | Sport | person | img:yes | https://en.wikipedia.org/wiki/Haseeb_Hameed
- `stephi-douglas` | Sport | person | img:no | https://en.wikipedia.org/wiki/Stephi_Douglas
- `cheetham-hill` | Why You Love Manchester | place | img:yes | https://en.wikipedia.org/wiki/Cheetham_Hill
- `chinatown-manchester` | Why You Love Manchester | place | img:yes | https://en.wikipedia.org/wiki/Chinatown,_Manchester
- `levenshulme` | Why You Love Manchester | place | img:yes | https://en.wikipedia.org/wiki/Levenshulme
- `longsight` | Why You Love Manchester | place | img:no | https://en.wikipedia.org/wiki/Longsight
- `lunar-new-year-manchester` | Why You Love Manchester | event | img:no | https://www.visitmanchester.com/whats-on/chinese-new-year-p352031
- `manchester-central-mosque` | Why You Love Manchester | place | img:yes | https://en.wikipedia.org/wiki/Manchester_Central_Mosque
- `sikh-temple-monton-street` | Why You Love Manchester | place | img:no | https://www.manchester.gov.uk/online-directories/libraries-directories/archives-and-local-history-directories/migration-and-ethnic-history/view-all-records/south-asian

### Totals after expansion
- Entities: 180 published (was 120). New: 60.
- Hydrated (summary+refs): 180/180.
- Reviewed CC/PD images: 98/180 (24 of the 60 new nodes carry an image; the rest show the honest "No image yet" state — no free image found, none fabricated).

### Gates (captured 2026-12-05)
- tsc --noEmit: clean. eslint: 0 errors (1 pre-existing warning). vitest: 350/350 pass (22 files). next build (webpack): clean.
- Live browser QA (real Chrome, mani-omega-nine.vercel.app): footer 180 things / 201 links; sampled image nodes (Rashford nw3333, Mosaku 149, Curry Mile 4176, Chinatown 2448, Central Mosque 640, Olusoga 960, Sterling 605, Cheetham Hill 640) all load naturalWidth>0; text-only nodes (Keith Stephens, Gita Bhavan, Yomi Mambu) show "No image yet" + "Evidenced"; 0 console/CSP errors.
- Security: expansion added only data + two data-tooling scripts (scripts/seed-expansion.ts, scripts/hydrate-image.ts); no API/route/middleware change, so the prior review (no Critical/High) stands. All new image URLs are on upload.wikimedia.org (CSP img-src allow-listed) — 0 CSP violations observed live.
- Provenance: every new entity has a source URL; every image validated through src/lib/content/media-manifest.ts and append-logged to decision_ledger (actor mani:hydrate).

## Image pass 2 (free/CC/PD + honest proxies) — 2026-12-05
Added 10 more images (batch-01 Haçienda floor-sign + batch-05 nine): Tosin Adarabioyo, Hetain Patel, Nadeem Aslam, Naomi Yang, Reece Noi, Sylvia Tella (portraits); Shree Swaminarayan Mandir Oldham + Longsight Market (buildings/place); Cottonopolis → "Manchester from Kersal Moor" (William Wyld, 1852, public domain) as an honest period proxy, captioned as such; The Haçienda → its floor sign.
All validated through media-manifest validator; all on upload.wikimedia.org; attribution captured; browser QA naturalWidth>0 for all; 0 CSP/console errors.

REJECTED on vetting (kept imageless rather than mislabel):
- moss-side-baptist-church → search returned a Liverpool (Page Moss Lane) church — wrong place.
- sikh-temple-monton-street → returned Christ Church on Monton Street — wrong building.
- ahmed-iqbal-ullah (person) → only the Centre named after him exists, not a portrait.
- w-arthur-lewis → only a St Lucia statue of him, not a portrait.
- marcus-rashford first hit was a stats chart (excluded by infographic filter; a real portrait was used instead).
Confirmed NO free image (honest empty state, not fabricated): elouise-edwards, Kath Locke, Louise Da-Cocodia, Ada Phillips, Coca Clarke, Erinma Bell, Locita Brandy, Yomi Mambu, Keith Stephens, Ras Makonnen, Peter Milliard, Gyani Sagar, Anwar Ditta, Shirin Hirsch, Kayo Chingonyi, Ayub Khan-Din, Qasim Akhtar, Roxy Shahidi, Granville Edwards, Alan Tottoh, Eric Noi, Stephi Douglas, Ferranti Mark 1, Tom Kilburn, Freddie Williams, and the dialect-word / book-cover nodes (where any image would mislead).

## FINAL TALLY
- 180 entities, 180/180 hydrated, 108 reviewed CC/PD images (session start: 120/120/59).
- Gates: tsc clean, vitest 350/350, eslint 0 errors, next build clean.
- All images credited to their Commons source (media_attribution + source_url on every entry; decision_ledger logged).

## Issue fixes (2026-12-05, crowdsourced + TDD)
### Durable global rate limit on POST /api/submit (was per-instance only)
Design crowdsourced: Groq + Mistral proposals, synthesised by a Haiku orchestrator subagent against the real code. Haiku caught that Mistral's window key (NOW()-INTERVAL) never limits and that Groq's date_trunc can't make 10-min buckets (epoch flooring needed); confirmed INSERT...ON CONFLICT...RETURNING is atomic without SELECT FOR UPDATE.
Implemented (recommended option):
- migrations/006_ip_rate_limit.sql — ip_rate_limit(client_ip text, window_start timestamptz, cnt integer check>=0, PK(client_ip,window_start)) + window_start index. Applied to Neon.
- src/lib/http/durable-rate-limit.ts — atomic upsert, window floored to a 10-min epoch bucket in Postgres (all instances agree), fail-OPEN on error/300ms timeout, one-shot neon() HTTP, opportunistic cleanup via after().
- src/app/api/submit/route.ts — in-memory limiter kept as a deny-only pre-filter; global durable check added; cleanup on ~2% of requests.
TDD: tests/unit/durable-rate-limit.test.ts RED-first (module missing) then 5 GREEN (threshold, fail-open on throw, fail-open on timeout, retry-after math, unknown IP) + a submit-route durable-deny wiring test.
KNOWN-BAD proofs captured:
- Neon integration: 20 parallel hits for one IP returned DISTINCT counts 1..20 in a single bucket, exactly 5 allowed (atomic). A boundary-straddling run showed 5+1 across two buckets — the documented fixed-window trade-off, not a race.
- Live production: 6 rapid POSTs -> 400x5 (bad body, no entity written) then 429; production wrote the Neon counter row (cnt=5; 6th short-circuited by the pre-filter). Confirms the deployed build uses the durable limiter.
Gates: tsc clean, eslint 0 errors/0 warnings, vitest 356/356, next build clean. Deployed to production.

### Also fixed
- eslint warning (unused var in hydrate-image.ts) -> now 0 warnings.

### Privacy note (owner)
ip_rate_limit stores client IPs transiently (<=20 min, auto-pruned) solely for abuse prevention. IPs are personal data; lawful basis = legitimate interest, minimal retention. Documented in SECURITY.md "Rate limiting and IP addresses". Not a blocker.

## Codex review follow-up + RELEASE (2026-12-05)
Addressed the Codex review's P0 "production/repository drift": all worktree work was uncommitted on branch fix/graph-evidence-v2 while the main checkout was a different branch (feat/discovery-graph-list), which is why Codex saw the old failing media-rights E2E and apparent drift. login/profile pages are not in this line of work (they belong to the other branch) — out of scope here.

Reconciled onto main (per owner: ship straight to main, no feature branches):
- Committed all work, rebased onto origin/main (integrating bf1e582 = batch-08 data), pushed straight to main. PR #18 closed and branch fix/graph-evidence-v2 deleted — no stray branch.
- Released commit (main): f4a7fd1e3d684a3b0690846f81d69e30bfcf8df1
- Production deployment: https://mani-5t7tyk598-2026oviscaleai.vercel.app  (alias https://mani-omega-nine.vercel.app)
- Migration applied: 006_ip_rate_limit (Neon).

Security fix (automated review, MEDIUM "fail-open rate limit attacker-inducible"): the durable limiter now FAILS CLOSED — on store error/timeout it returns a degraded 503 + Retry-After instead of allowing, so a flood that induces row-lock contention on one IP cannot bypass the cap. Per-instance in-memory pre-filter still runs first. TDD: durable-rate-limit tests updated red->green; submit-route test added for 503-on-degraded.

E2E runnability (Codex P0): playwright.config now runs the production build (next build --webpack + next start) instead of the Turbopack dev server, which crashes resolving a pages-router manifest inside a linked git worktree. E2E now runs standalone from the worktree.

Verification at release:
- tsc clean; eslint 0 errors/0 warnings; vitest 357/357; integration 1/1; next build clean.
- Playwright E2E 22/22 (desktop+mobile) standalone from the worktree.
- Production smoke test (tests/e2e/smoke.spec.ts) 12/12 live: required routes no 404, 3 graph modes, hero image naturalWidth>0, honest empty-media state, no console/CSP errors.
- Rate limit live: 400x5 then 429; Neon atomicity proof (20 parallel -> distinct 1..20, exactly 5 allowed).

Still owner/legal (not code): living-person consent/objection/takedown before public promotion; ~72 imageless nodes kept honest (no misleading proxies).

## Final release (2026-12-05, redeploy + full checks)
- Released commit (main): 9f11f0a192c32e470df326bb59d7c2f0593c571f (live = main tip).
- Production: https://mani-quwn4h7yq-2026oviscaleai.vercel.app (alias https://mani-omega-nine.vercel.app).
- Console hygiene (Codex P2): Next's built-in 404 applied an inline style that the nonce CSP blocked, logging a CSP error on every missing route. Added a class-styled custom not-found page (src/app/not-found.tsx + .nf styles); the CSP error is gone. Smoke test added that a 404 route renders the custom page with no CSP violation. (Homepage had no font-preload warnings on this build.)
- Full checks at release: tsc clean; eslint 0/0; vitest 357/357; integration 1/1; next build clean; Playwright E2E 22/22 standalone; production smoke 14/14 live (incl. the 404 CSP test); rate limit 400x5 then 429 live; responsive screenshots at 390/768/1440 (no overflow) in docs/evidence/screenshots/.
- Remaining are owner/legal or a separate branch: living-person consent/takedown; login/profile (belong to feat/discovery-graph-list, not this line); ~72 imageless nodes (deliberate honest empty state).
