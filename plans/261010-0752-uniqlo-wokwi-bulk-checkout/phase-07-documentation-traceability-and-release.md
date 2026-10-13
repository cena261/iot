---
phase: 7
title: "Documentation, traceability, and release hygiene"
status: pending
priority: P1
effort: "10h"
dependencies: [6]
branch: redesign/uniqlo-wokwi-bulk-checkout
---

# Phase 7: Documentation, traceability, and release hygiene

## Goal

Turn the verified bulk-checkout implementation and immutable two-run evidence into a truthful final-project package: complete B01-B15 plus TC01-TC11 traceability, required course documents/presentation/human video gate, and a credential-free committed branch whose remote HEAD exactly matches the reviewed local release.

## Context Links

- [Plan overview](./plan.md)
- [Atomic live evidence](./phase-06-e2e-evidence-and-deliverables.md)
- Authoritative bulk decision created in Phase 1: `docs/decisions/uniqlo-wokwi-bulk-checkout.md`
- [Current technical report](../../docs/report/bao-cao-ky-thuat.md)
- [Current demo script](../../docs/demo-script.md)

## Key Insights

- Documentation is part of the assessed system: it must distinguish simulated UHF inventory output from MFRC522 behavior.
- Test IDs are useful only when each maps to a concrete automated result or immutable evidence path.
- Secret scanning alone cannot catch unrelated files or omissions; final release hygiene needs a complete branch-diff manifest against the recorded `main` base.

## Requirements

- Do not rewrite historical weekly branches or `docs/weekly/`; describe them as the pre-feedback progression.
- Use measured values only from `evidence/bulk-final/summary.json`; never invent or round a passing result.
- Keep `.env`, failed attempts, helper output and the user's untracked demo notes outside commits.
- Audit the entire indexed branch plus all differences from `main`, not only the last staged documentation commit.

## Files to Create / Modify

| Action | Absolute path | Purpose |
|---|---|---|
| Modify | `/Users/cena/Documents/IoT_final/README.md` | Make the bulk workflow the final-product entry point |
| Modify | `/Users/cena/Documents/IoT_final/docs/decisions/uniqlo-wokwi-bulk-checkout.md` | Record final implementation/evidence decisions and measured results |
| Modify | `/Users/cena/Documents/IoT_final/docs/project-scope.md` | Record scope pivot, outcome, non-goals and Wokwi boundary |
| Modify | `/Users/cena/Documents/IoT_final/docs/architecture.md` | Final four-layer, state and sequence diagrams |
| Modify | `/Users/cena/Documents/IoT_final/docs/wiring.md` | Six selectors, Place Basket and simulation-only pin note |
| Modify | `/Users/cena/Documents/IoT_final/docs/mqtt-topics.md` | Final inventory/mode/session/cart/checkout contracts |
| Modify | `/Users/cena/Documents/IoT_final/docs/node-red-flow.md` | Canonical state, rules, expiry, UI bundle and idempotency |
| Modify | `/Users/cena/Documents/IoT_final/docs/dashboard.md` | Customer/operations use, recovery and screenshots |
| Modify | `/Users/cena/Documents/IoT_final/docs/setup-guide.md` | Install/run both Dashboard routes, browser setup and bulk/legacy operation |
| Modify | `/Users/cena/Documents/IoT_final/docs/tools-evaluation.md` | Describe UHF-output emulation, selector zone and final middleware/UI semantics |
| Modify | `/Users/cena/Documents/IoT_final/docs/extras-telegram.md` | Align history/revenue/receipt behavior with canonical idempotency and operations UI |
| Modify | `/Users/cena/Documents/IoT_final/docs/test-cases.md` | Map B01-B15 to exact test and evidence |
| Modify | `/Users/cena/Documents/IoT_final/docs/test-report.md` | Record full suite and final run results |
| Modify | `/Users/cena/Documents/IoT_final/docs/e2e-results.md` | Record correlations, latencies, reconnects and cleanup |
| Modify | `/Users/cena/Documents/IoT_final/docs/demo-script.md` | Five-minute Uniqlo-like basket demonstration |
| Modify | `/Users/cena/Documents/IoT_final/docs/report/bao-cao-ky-thuat.md` | Final report with truthful simulator limitation |
| Create | `/Users/cena/Documents/IoT_final/docs/report/bao-cao-ky-thuat.docx` | Final formatted report generated from the reviewed current report source |
| Create | `/Users/cena/Documents/IoT_final/docs/report/bao-cao-ky-thuat-review.pdf` | Canonical committed LibreOffice render that the human reviewer actually inspects |
| Create | `/Users/cena/Documents/IoT_final/docs/presentation/final-slides.md` | Reviewable source for the final presentation |
| Create | `/Users/cena/Documents/IoT_final/docs/presentation/smart-checkout-final.pptx` | Final slide deck/poster deliverable |
| Create | `/Users/cena/Documents/IoT_final/docs/presentation/smart-checkout-final-review.pdf` | Canonical committed slide render that the human reviewer actually inspects |
| Create | `/Users/cena/Documents/IoT_final/docs/deliverables-checklist.md` | Map all workbook deliverables to owner, status and exact evidence |
| Create | `/Users/cena/Documents/IoT_final/docs/qa-preparation.md` | Individual and cross-layer oral-defense questions for all members |
| Create | `/Users/cena/Documents/IoT_final/docs/work-log.md` | Honest per-member actual-hours/evidence log with 60-hour target |
| Create | `/Users/cena/Documents/IoT_final/docs/demo-checklist.md` | Demo-day preflight, rollback, roles and evidence checklist |
| Create | `/Users/cena/Documents/IoT_final/docs/demo-video.md` | User-owned recording/upload gate with final link and owner/date |
| Create | `/Users/cena/Documents/IoT_final/docs/final-visual-review.md` | User-owned page/slide visual-review attestation bound to Office and rendered-PDF hashes |
| Create | `/Users/cena/Documents/IoT_final/scripts/build-final-documents.mjs` | Deterministically generate DOCX and PPTX from reviewed sources/evidence |
| Create | `/Users/cena/Documents/IoT_final/scripts/office-build-lock.json` | Pin LibreOffice build, exact embedded font files/hashes and canonicalization versions |
| Create | `/Users/cena/Documents/IoT_final/scripts/verify-final-deliverables.mjs` | Validate workbook checklist, Office packages, Q&A/log/demo/video gates |
| Create | `/Users/cena/Documents/IoT_final/scripts/generate-final-test-results.mjs` | Execute offline owning suites and bind their exact results to immutable Phase 4/6 live receipts |
| Create | `/Users/cena/Documents/IoT_final/evidence/final-test-results.json` | Schema-1 executed B/TC test receipt and hashes of imported live proofs |
| Modify | `/Users/cena/Documents/IoT_final/package.json` | Add pinned document-generation dependencies and final-deliverable scripts |
| Modify | `/Users/cena/Documents/IoT_final/package-lock.json` | Lock document-generation dependencies |
| Modify | `/Users/cena/Documents/IoT_final/scripts/verify-bulk-docs.mjs` | Enforce final traceability, links, measured values and prohibited claims |
| Create | `/Users/cena/Documents/IoT_final/scripts/verify-redesign-manifest.mjs` | Compare the complete branch diff/evidence against phase file tables and exclusions |
| Modify | `/Users/cena/Documents/IoT_final/scripts/secret-scan.sh` | Safely scan indexed Office XML, canonical PDF text/metadata and generic credential candidates with self-tests |

## Tasks & Steps

### Task 7.1 - Update architecture, operation and demo narrative

- **Goal:** make the final product understandable and demonstrable without contradicting the implementation.
- **Target files and symbols:** README; decision, scope, architecture, wiring, MQTT, Node-RED, Dashboard and demo documents from the file table.
- **Steps:**
  1. Present selector zone -> ESP32 adapter -> MQTT inventory -> Node-RED reconcile -> customer/operations pages -> device feedback across the course's four layers in README, architecture, setup and tool-evaluation documents.
  2. Explain that each selector represents one garment EPC already present in a simulated UHF/RAIN read zone. State explicitly that Wokwi does not simulate RF/anti-collision and MFRC522 does not read the basket in bulk.
  3. Document persisted-domain versus presentation states, mode/boot/connection/epoch/session/revision correlations, reconnect/bootstrap abort, internal-only tokenized Dashboard actions, device allowlist, retention, expiry, commit-time CAS, crash-limit wording and safe recovery. State explicitly that shared-broker unsigned device uplinks are spoofable and page separation under one Basic Auth identity is not RBAC.
  4. Document the six simulation-only pins and warn that strapping-capable assignments are not a production PCB recommendation.
  5. Replace the current final demo path with the visible five-tag basket, duplicate-SKU aggregation, unknown-tag blocked Confirm, recovery, one checkout, operations diagnostics and device downlink. Update setup instructions for `/dashboard/checkout`, `/dashboard/operations`, `playwright@1.64.0` Chromium setup and BULK/LEGACY recovery.
  6. Rewrite current tool evaluation from sequential MFRC522 semantics to the truthful selector/UHF-output model while retaining MFRC522 as an explicit legacy fallback.
  7. Update Telegram extras for internal winning-commit history/revenue, MQTT checkout as observation-only, canonical order dedup, attempt semantics and the disclosed asynchronous crash window; tests must not promise or trigger live receipts unintentionally.
  8. Describe weekly branches/docs as historical progress rather than deleting or rewriting them.
- **Success criteria:** a reader can operate both pages and narrate the demo accurately; no current document attributes UHF bulk behavior to MFRC522.
- **Verify:** `node scripts/verify-bulk-docs.mjs --phase narrative` exits 0 and prints exactly `BULK_NARRATIVE_OK`; it checks owned terms, links and prohibited claims by document rather than one global alternation.

### Task 7.2 - Complete bulk, legacy and measured-result traceability

- **Goal:** bind every promised bulk and preserved legacy behavior to an executed named test or immutable artifact and publish only measured results.
- **Target files and symbols:** `docs/test-cases.md`, `test-report.md`, `e2e-results.md`, technical report, decision document and `evidence/bulk-final/summary.json`.
- **Steps:**
  1. Require exactly the 15 unique IDs `B01` through `B15` plus preserved legacy `TC01` through `TC11`, each with behavior, owning layer, explicit final result and proof. Map empty-cart, duplicate-window, abandonment, offline and middleware no-response/recovery explicitly; include the stable zero-EPC Place Basket result.
  2. Import and map every summary field: both run IDs, item quantities/totals, all four latency metrics per run, reconnect count, terminal LWT, Dashboard session/revision/order correlation and cleanup state. Reject manual numbers or booleans that disagree.
  3. Link every final evidence path, including both Dashboard receipts/screenshots and both LCD screenshots. Require exactly the ten non-summary run artifacts in `summary.json::artifactHashes`, verify each hash, and validate `summary.json` itself by its schema/content rather than an impossible self-hash.
  4. State duplicate-safe guarantees only for running-process/after-flush replay. Retain the disclosed asynchronous persistence/Telegram crash window and avoid cross-system exactly-once language.
  5. Record the Phase 4 connected legacy receipt separately from the two final bulk runs so budget and coverage are not conflated.
  6. Preserve any documented first-failure attempt and Kongming disposition if Phase 6 required one; do not present only the eventual pass.
  7. Run only credential-free/offline owning suites through `scripts/generate-final-test-results.mjs`; never launch Wokwi or rerun the Phase 4/6 live scenarios from documentation traceability. Parse TAP/JUnit by exact test name and require an executed pass with no `SKIP`, `TODO`, `only` or unselected case; source-text presence alone never counts. Atomically write schema-1 `evidence/final-test-results.json` with the exact Phase 1-6 implementation fingerprint, generation timestamp, command/suite identity, every B/TC test ID plus exact executed test name/status, and `{path,sha256,schema,fingerprint}` imports for `evidence/bulk-connected-regression.json` and `evidence/bulk-final/summary.json`. Hash mismatch, stale fingerprint or missing immutable live receipt fails without a live rerun.
  8. Add verifier mutations for duplicate/missing ID, fabricated/comment-only test, skipped/todo/only/unselected or stale executed name, missing proof, wrong total/reconnect/LWT/cleanup, wrong latency, bad artifact hash, missing hashed artifact, missing final-test receipt and either imported live-receipt hash mismatch.
- **Success criteria:** all B01-B15 and TC01-TC11 IDs have an owner, executed result and proof; report numbers exactly match machine-readable evidence.
- **Verify:** `node scripts/verify-bulk-docs.mjs --phase traceability` exits 0 and prints exactly `BULK_TRACEABILITY_OK`; it executes/reads every owning suite and runs all B/TC/source/execution/evidence/summary mutation fixtures above.

### Task 7.3 - Complete final-course artifacts and the human video gate

- **Goal:** close the final-week deliverables that the original plan left incomplete without fabricating student work or an external video URL.
- **Target files and symbols:** checklist, Q&A, work log, demo checklist/video record, Markdown report/slides, generated DOCX/PPTX, `build-final-documents.mjs`, `verify-final-deliverables.mjs`, package manifests.
- **Steps:**
  1. Create `docs/deliverables-checklist.md` with every workbook deliverable, exact path/link, primary owner, cross-reviewer, status and proof; no item may be silently omitted or marked complete from a plan alone.
  2. Create at least 30 short oral-defense questions/answers grouped by Sensing, Network, Middleware, Application and cross-cutting topics. Give each of Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú and Diệp Thái Khang a primary section plus questions from the other layers.
  3. Create `docs/work-log.md` with week/date/task/actual hours/evidence rows and totals for each member. State that 52h is an agent-assisted implementation estimate, not student time; initialize unverifiable entries as `PENDING_USER_ACTION`, never prefill unperformed hours, and require each member to supply an explicit typed-name attestation, attestation date and statement that the rows are their own actual work before the 60h/SV submission gate can pass. The verifier can validate schema, arithmetic, evidence-path existence and attestation presence/format, but documentation must explicitly say it cannot determine whether a person's claim is truthful.
  4. Create `docs/demo-checklist.md` for credentials/token availability without values, one middleware instance, Wokwi budget, browser, bulk/legacy modes, evidence tag, speaker roles, failure fallback and post-demo cleanup.
  5. Update the report source and create reviewable slide source. Use exact locked `docx`, `pptxgenjs`, `fflate@0.8.2` and `pdf-lib@1.17.1` dependencies in `build-final-documents.mjs`. Canonicalize DOCX/PPTX after generation: set fixed OOXML core created/modified properties, remove volatile application/runtime fields, sort ZIP entries lexicographically, assign every entry the same fixed DOS timestamp/mode, clear ZIP comments/extra fields and use one fixed compression level. Generate `bao-cao-ky-thuat.docx` and `smart-checkout-final.pptx` only from current sources and immutable evidence; never embed remote tracking content, secrets or unverified measurements.
  6. Create `docs/demo-video.md` with recording owner, recording date, exact scenario/evidence tag and final public/submission URL. Recording and upload are explicit user-owned external actions: `PENDING_USER_ACTION` or a placeholder blocks release, while the verifier accepts only an `https` URL with no credentials/query token.
  7. Validate DOCX/PPTX ZIP structure, required headings/slides, member names, simulator limitation, evidence-linked numbers, images and no broken relationship/placeholder. Require `office-build-lock.json` to pin exact `LibreOffice 26.8.0.3 bce0998afefdbc355585ca324285661a2170ba77` plus bundled font hashes: Regular `76d04c18ea243f426b7de1f3ad208e927008f961dc5945e5aad352d0dfde8ee8`, Italic `e5bae5c4cde31f22142753855f4f8fb86da6ff39955ed3c0a11248b0d16948b0`, Bold `788abee4c806d660e8aee46689dd8540cd4bb98da03dcc9d171ce3efd99a9173`, and BoldItalic `698da70fc191cc5f33ad4d6d3fe830fe4624b898ea2e3169955928b7c491f1ee` under the LibreOffice `LiberationSans-*.ttf` resource paths; document generation uses only that family. Before rendering, require `soffice --version` and all font hashes to match. Run exact isolated-profile `soffice --headless` conversions into owned temporary directories, then canonicalize each raw PDF with the pinned library by removing XMP/trailer IDs and volatile Info keys, applying fixed metadata/dates, stable object serialization and fixed save options. Commit the resulting `bao-cao-ky-thuat-review.pdf` and `smart-checkout-final-review.pdf`; use `pdfinfo` for nonzero page/slide counts and `pdftotext` plus size checks for nonblank required text. Missing/mismatched tools, fonts or conversion invokes the Failure Protocol rather than claiming visual approval.
  8. Build and render twice in separate temporary directories and isolated LibreOffice profiles while varying ambient timezone and injected wall-clock fixture. Require byte-identical DOCX, PPTX and both canonical PDF hashes across both runs and equality with the committed outputs. Add fixtures whose raw OOXML core dates, ZIP timestamps, PDF CreationDate/ModDate/XMP/trailer ID and generation time differ but canonical bytes remain equal; a real content/font/LibreOffice change must differ and fail until explicitly reviewed.
  9. Initialize `docs/final-visual-review.md` with the exact Office/canonical-PDF hashes and page/slide counts but status `PENDING_USER_ACTION`, print `FINAL_VISUAL_REVIEW_PENDING`, and pause the phase executor for a human reviewer. The reviewer supplies typed name/date and a checkbox/result for every committed PDF page/slide covering clipping, overlap, broken glyphs and image legibility. Pending status, a binary/hash mismatch or any unchecked item blocks release; the verifier validates receipt binding but does not claim to automate human visual judgment.
  10. Make `verify-final-deliverables.mjs` enforce all checklist rows, Q&A count/layer/member coverage, work-log arithmetic/evidence/attestation schema, demo checklist, video gate, two-build/two-render byte equality, pinned environment/font lock, deterministic Office/PDF outputs, source/output fingerprints, exact `soffice --headless` render checks and the hash-bound human visual-review receipt.
- **Success criteria:** every required final-course artifact exists and validates; actual student logs and user-owned video are complete rather than inferred or fabricated.
- **Verify:** after the explicit human-review pause is resolved, `npm run build:final-documents && node scripts/verify-final-deliverables.mjs` exits 0 and prints exactly `FINAL_DELIVERABLES_OK`; negative fixtures cover missing workbook row, missing/invalid member attestation, bad hour sum or evidence path, member/layer Q&A omission, placeholder/tokenized video URL, stale Office output, broken ZIP relationship, unpinned LibreOffice/font drift, failed/nonblank headless rendering, OOXML/PDF time/metadata variation, non-identical second build/render, pending/unchecked visual review, receipt hash mismatch and unverified measurement.

### Task 7.4 - Enforce the complete redesign manifest

- **Goal:** catch missing planned outputs, accidental files and historical/user-file contamination before commit.
- **Target files and symbols:** `scripts/verify-redesign-manifest.mjs`; every phase's file table; Git diff from `ef982418714f6a26a503ad494da1368b410f4826`.
- **Steps:**
  1. Parse all seven phase file tables in phase order and normalize duplicate paths. The first `Create` owns a path that must be absent at recorded base and present in the final candidate; the first `Modify` owns a path that must exist at base and differ in the candidate; later Modify entries are valid. Require every planned Create and Modify, not merely a subset.
  2. Freeze metadata to exactly ten files: `plan.md` plus Phase 01 through Phase 07 in this plan directory, `plans/260921-0822-smart-checkout-final/reports/research-261010-1415-uniqlo-bulk-checkout.md`, and `plans/journals/2026-10-11-plan-uniqlo-like-wokwi-bulk-checkout.md`. Reject every other changed path under those metadata roots.
  3. Build candidate state from NUL-delimited `git status --porcelain=v2 -z --untracked-files=all`, then combine recorded-base-to-HEAD, index and worktree objects. Worktree mode must see an untracked planned Create and an unexpected untracked file; no `git diff`-only implementation is accepted. Reject every unplanned delete, type-change, unmerged, rename or copy (`D/T/U/R/C`) and require the actual candidate set to equal normalized planned paths plus the exact ten metadata files.
  4. Require `git merge-base HEAD ef982418714f6a26a503ad494da1368b410f4826` to equal that recorded base. For `week-03` through `week-10`, accept the exact recorded tip from a verified local ref or `origin/week-*` when local is absent; if both exist they must agree. Missing/changed refs fail.
  5. Implement three distinct modes: `--mode worktree` audits the combined HEAD/index/worktree candidate; `--mode staged` requires the complete planned candidate to be in the index before commit with no unstaged tracked change or untracked intended/unknown file; `--mode release` reads the manifest only from committed `HEAD`, requires every planned/metadata artifact committed, and requires both `git diff --quiet` and `git diff --cached --quiet`. All modes permit only the two named local demo-note exclusions and ignored runtime paths.
  6. Permit only the two named demo notes plus ignored `.env`, `evidence/tmp`, editor and runtime files as local-only exclusions. Their presence is a positive fixture and does not fail; the same path tracked/staged/committed fails. Require no diff under `docs/weekly/`.
  7. Require `docs/decisions/connectivity-spike.md` when Wokwi accounting changed, and validate the two-run final tag plus Phase 4 legacy receipt.
  8. Add equality/mutation fixtures for untracked planned Create, untracked unexpected path, extra, missing Create, unchanged Modify, delete, type change, rename, copied path, metadata extra, wrong merge base, local/remote ref fallback/mismatch, allowed local exclusion and indexed local exclusion.
- **Success criteria:** the full branch is neither broader nor narrower than the reviewed seven-phase contract.
- **Verify:** `node scripts/verify-redesign-manifest.mjs --mode worktree --base ef982418714f6a26a503ad494da1368b410f4826` exits 0 and prints exactly `REDESIGN_MANIFEST_OK`; all ownership, equality, status, metadata/ref and local-exclusion fixtures above pass.

### Task 7.5 - Run final documentation, secret and staged-diff gates

- **Goal:** leave a credential-free, internally consistent index ready for the final commit-and-push task.
- **Target files and symbols:** entire Git index/branch diff; no credential or unrelated untracked file.
- **Steps:**
  1. Run final docs, executed-test traceability, final-deliverable and worktree-manifest groups before staging. Generate `evidence/final-test-results.json` only from offline suites plus hash-verified Phase 4/6 live receipts. Resolve only mismatches within approved file tables; scope additions require a plan update and re-review.
  2. Leave failed/temp attempts untracked under `evidence/tmp`; do not delete evidence needed for a documented failure disposition.
  3. Confirm `docs/demo-week-05.md` and `docs/demo-week-06.md` remain untracked and unstaged unless the user explicitly changes scope.
  4. Extend `secret-scan.sh` to inspect indexed `.docx`, `.pptx` and `.xlsx` ZIP/XML content without printing matches. Validate every archive entry before reading, reject absolute/drive/`..` names, symlinks, excessive entry count and excessive total uncompressed size, stream only allowlisted XML/text parts, and install a cleanup trap; never use unsafe `unzip -o` extraction. For the two exact planned canonical review PDFs, require page/file bounds, fixed allowlisted `pdfinfo` metadata and successful `pdftotext`, then scan extracted text and metadata; any other new PDF fails the manifest. Preserve value-based `.env`/Keychain checks and add a mechanical full-index generic-candidate gate for private-key headers, non-placeholder credential assignments, Basic/Bearer auth, Telegram/Wokwi token shapes, concrete HiveMQ hosts and chat IDs.
  5. Define an exact placeholder allowlist (blank assignment, `<placeholder>`, `${VAR}` and documented dummy fixtures) and self-tests for each accepted placeholder and rejected real-looking candidate. Include safe and malicious `.docx/.pptx/.xlsx` fixtures for traversal, absolute path, symlink, excess entry count/size and credential-shaped XML, plus generated bounded PDFs with credential-shaped text/metadata, unexpected metadata, excessive pages/size and parser failure. Scanner errors fail closed and output only key/category plus path.
  6. Stage only reviewed paths. Staged-manifest mode requires the whole candidate in the index with no unstaged tracked change or untracked intended/unknown file, while permitting the named local-only exclusions. Run branch, cached and worktree whitespace checks.
  7. Require no `.env`, private key, credential, broker hostname value, Telegram configuration, auth header, failed helper output or local browser profile in the index.
  8. Use coherent Conventional Commit scopes during implementation and never force-push or rewrite historical week branches.
- **Success criteria:** docs, traceability, manifest, secret scan and diff checks all pass; staged paths exclude both user demo notes and temp output.
- **Verify:** `node scripts/verify-bulk-docs.mjs --phase final && node scripts/verify-final-deliverables.mjs && node scripts/verify-redesign-manifest.mjs --mode staged --base ef982418714f6a26a503ad494da1368b410f4826 && ./scripts/secret-scan.sh --self-test && ./scripts/secret-scan.sh && git diff --check ef982418714f6a26a503ad494da1368b410f4826...HEAD && git diff --cached --check && git diff --check && ! git diff --cached --name-only | rg '(^|/)\.env($|\.)|evidence/tmp|docs/demo-week-0[56]\.md'` exits 0 and prints exactly `BULK_DOCS_OK`, `FINAL_DELIVERABLES_OK`, `REDESIGN_MANIFEST_OK`, `SECRET_SCAN_SELF_TEST_OK` and `SECRET_SCAN_OK` from the verifiers.

### Task 7.6 - Commit, push and verify the remote release

- **Goal:** make the reviewed implementation available on exactly the redesign branch without rewriting any historical ref.
- **Target files and symbols:** reviewed index/branch only; remote `origin/redesign/uniqlo-wokwi-bulk-checkout`; immutable local/remote week refs.
- **Steps:**
  1. Re-run Task 7.5, record local HEAD/base and snapshot exact remote `week-03` through `week-10` hashes without printing remote credentials. Fail if the redesign remote already diverges; never pull/rebase/force as an automatic workaround.
  2. Create coherent Conventional Commit(s) from only the exact manifest allowlist; no AI attribution, `.env`, demo notes, temp/private evidence or browser profile. Re-run release manifest, final docs/deliverables, full-index secret scan and `git diff --quiet && git diff --cached --quiet` on committed HEAD before push.
  3. Push explicitly with `git push -u origin HEAD:refs/heads/redesign/uniqlo-wokwi-bulk-checkout`; prohibit `--force`, wildcard refspecs and pushes to `main` or any `week-*` branch.
  4. Read `git ls-remote origin refs/heads/redesign/uniqlo-wokwi-bulk-checkout` and require its single hash to equal `git rev-parse HEAD`. Re-read every remote week ref and require byte-for-byte equality with the pre-push snapshot and recorded tips.
  5. Require a clean tracked index/worktree after push while permitting only the named untracked demo notes and ignored local runtime paths. Report commit hashes and remote equality in terminal/final handoff output only; never mutate a tracked receipt or checklist after the final commit/push.
- **Success criteria:** reviewed commits exist remotely at the exact local HEAD, historical refs are unchanged, and no force or out-of-scope path was pushed.
- **Verify:** `node scripts/verify-redesign-manifest.mjs --mode release --base ef982418714f6a26a503ad494da1368b410f4826 && git diff --quiet && git diff --cached --quiet && ./scripts/secret-scan.sh && test "$(git ls-remote origin refs/heads/redesign/uniqlo-wokwi-bulk-checkout | cut -f1)" = "$(git rev-parse HEAD)"` exits 0 and prints `REDESIGN_MANIFEST_OK` plus `SECRET_SCAN_OK`; the recorded pre/post remote week-ref maps are identical.

## Todo

- [ ] Final architecture/operation/demo documents tell one consistent bulk-checkout story.
- [ ] B01-B15 and TC01-TC11 map to executed named tests and immutable evidence.
- [ ] Measured report values equal `summary.json` exactly.
- [ ] Final DOCX, slides, checklist, Q&A, honest work log, demo checklist and user-owned video/link gate pass.
- [ ] Complete branch manifest has no missing, extra or denied path.
- [ ] Full-index secret scan and staged-diff gates pass.
- [ ] Conventional Commit(s) are pushed without force and remote HEAD/local HEAD match while week refs stay unchanged.

## Acceptance Traceability

| Acceptance | Final documentation proof |
|---|---|
| Wokwi-only Uniqlo-like workflow | README, scope, architecture and demo script |
| Truthful RFID boundary | Decision, wiring and technical report limitation |
| Four IoT layers, uplink/downlink/automation | Architecture and report rubric mapping |
| Correct set semantics and total | B01-B05 plus two-run summary |
| Safe failures and idempotency | B06-B14 plus crash-boundary wording |
| Protected responsive UI | B15 plus Dashboard evidence |
| Preserved legacy/course behavior | TC01-TC11 executed regression crosswalk |
| Complete course submission | DOCX, PPTX, checklist, Q&A, work log, demo checklist and video gate |
| Reviewable credential-free branch | Manifest, archive-safe full-index secret scan and remote-head equality |

## Dependency Map

- Consumes only the immutable Phase 6 final tag and all earlier green phase outputs.
- Does not change runtime semantics; any required runtime change returns to its owning phase and checkpoint.
- Produces the final report/slides/submission pack, demo path and remotely verified branch handoff.

## Risk Assessment

- **Report drifts from evidence:** machine-check every measured value and path against the summary.
- **Historical narrative rewritten:** deny changes under `docs/weekly/` and preserve week branches.
- **Manifest false positive/negative:** parse exact file tables and test both missing and unexpected paths.
- **Secret scanner gives false confidence:** pair value scan with generic-pattern review and exact denylist.
- **Unsafe Office archive inspection:** stream validated entries with count/size limits and traversal/symlink fixtures.
- **Human deliverable unverified:** block on each member's explicit attestation, the user's real video URL and a hash-bound page/slide visual-review receipt; mechanical checks validate form and evidence paths, not the truth of human claims.
- **Push changes history:** use one explicit feature-branch refspec, no force, and compare historical remote refs before/after.

## Security Considerations

- Do not copy environment output into reports, logs, screenshots or Markdown examples.
- Redact infrastructure identity from evidence; device/session/order identifiers are allowed only where needed for correlation.
- Scan the entire Git index, including binary Office artifacts already tracked, with the repository's value-based scanner.
- Keep authenticated Dashboard screenshots free of browser password prompts, terminal history and operator secrets.

## Failure Protocol
If any Verify step does not meet its stated pass condition, STOP this phase.
Do not improvise a fix, retry blindly, or reason around the failure.
Spawn the `kongming` subagent for next-step counsel and pass:
- the phase and task id,
- what you attempted (the steps you ran),
- the exact command and its full output,
- the pass condition it failed to meet.
Apply kongming's guidance, then re-run the Verify step.
If `kongming` cannot be spawned in this environment, STOP and report the same
failure evidence to the user. Never continue by self-reasoning.


## Execution sync — 2026-10-11

Narrative docs and human truth templates delivered; Office/hours/video/release remain pending. Overall execution uses `redesign/uniqlo-dayo`. The user requested compile-only implementation with no tests, test scripts or shell scripts. Original acceptance checkboxes remain unchecked until their full evidence is available; no Wokwi/live pass is claimed. See [implementation ledger](./plan.md#execution-override-and-implementation-ledger--2026-10-11).
