# The whole publish chain for one prose file, from a writer output to a dry-run
# text manifest. Run it as:
#
#   mani-publish.ps1 <stem> <batch-number>
#
# where <stem> names $d\<stem>-prose.json and <batch-number> is the manifest
# number build-manifests.mjs writes.
#
# Two prunes, for two different refusal lists: prune-judged acts on the judge's
# refusals, prune-unsupported on the grounding, citation and banned-phrase ones.
# Running only the first published 0 of 24 bodies on 1 January 2027; adding the
# second took the same batch to 16.
#
# The re-validate and re-judge in steps 7 are NOT belt-and-braces.
# build-manifests.mjs:155 checks the JUDGE file's own bodyHash against the body
# it is about to publish, and :151 checks the REPORT's. After pruning, both
# refer to a body that no longer exists, so every pruned entry is silently
# dropped unless validate and judge are run again on the pruned text.
param([Parameter(Mandatory=$true)][string]$Stem, [Parameter(Mandatory=$true)][string]$Batch)
$ErrorActionPreference = "Stop"
$repo = "C:\Users\eetad\Apps 2\Oviscale\Mani"
$d    = "C:\Users\eetad\Apps 2\Backups\mani-hydrate-working-set-2027-01-01"
Set-Location $repo
$src = "$d\$Stem-prose.json"
if (-not (Test-Path $src)) { throw "no prose file at $src" }

Write-Output "=== 1/7 dedupe ==="
node "scripts/hydrate/dedupe-prose.mjs" $src "$d\$Stem-dedup.json" --report "$d\$Stem-dedupe-report.json"
if ($LASTEXITCODE -ne 0) { throw "dedupe failed $LASTEXITCODE" }

Write-Output "=== 2/7 fix citations ==="
node "scripts/hydrate/fix-citations.mjs" "$d\$Stem-dedup.json" "$d\$Stem-fixed.json" --report "$d\$Stem-cit-report.json"
if ($LASTEXITCODE -ne 0) { throw "fix-citations failed $LASTEXITCODE" }

Write-Output "=== 3/7 validate ==="
node "scripts/hydrate/validate-prose.mjs" "$d\$Stem-fixed.json" "$d\$Stem-report.json"
if ($LASTEXITCODE -ne 0) { throw "validate failed $LASTEXITCODE" }

Write-Output "=== 4/7 judge ==="
doppler run --project oviscale-platform --config dev --silent -- `
  node "scripts/hydrate/judge-prose.mjs" "$d\$Stem-fixed.json" "$d\$Stem-report.json" "$d\$Stem-judged.json" --providers groq,openrouter,mistral,xai
if ($LASTEXITCODE -ne 0) { throw "judge failed $LASTEXITCODE" }

Write-Output "=== 5/8 prune the judge's refusals ==="
node "scripts/hydrate/prune-judged.mjs" "$d\$Stem-fixed.json" "$d\$Stem-judged.json" `
  "$d\$Stem-judgepruned.json" --report "$d\$Stem-prune-report.json"
if ($LASTEXITCODE -ne 0) { throw "prune failed $LASTEXITCODE" }

Write-Output "=== 6/8 prune the lexical refusals ==="
node "scripts/hydrate/prune-unsupported.mjs" "$d\$Stem-judgepruned.json" "$d\$Stem-pruned.json" `
  --report "$d\$Stem-lexprune-report.json"
if ($LASTEXITCODE -ne 0) { throw "lexical prune failed $LASTEXITCODE" }

Write-Output "=== 7/8 re-validate and re-judge the pruned bodies ==="
node "scripts/hydrate/validate-prose.mjs" "$d\$Stem-pruned.json" "$d\$Stem-report2.json"
if ($LASTEXITCODE -ne 0) { throw "re-validate failed $LASTEXITCODE" }
doppler run --project oviscale-platform --config dev --silent -- `
  node "scripts/hydrate/judge-prose.mjs" "$d\$Stem-pruned.json" "$d\$Stem-report2.json" "$d\$Stem-rejudged.json" --providers groq,openrouter,mistral,xai
if ($LASTEXITCODE -ne 0) { throw "re-judge failed $LASTEXITCODE" }

Write-Output "=== 8/8 build the text manifest ==="
node "scripts/hydrate/build-manifests.mjs" --sources "$d\merged-sources.json" --expanded "$d\merged-expanded.json" `
  --lead "$d\found-images-5.json" --batch $Batch `
  --prose "$d\$Stem-pruned.json" --report "$d\$Stem-report2.json" --judge "$d\$Stem-rejudged.json"
Write-Output "PUBLISH CHAIN EXIT $LASTEXITCODE"
