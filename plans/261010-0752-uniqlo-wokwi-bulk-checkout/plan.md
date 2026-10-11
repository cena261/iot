---
title: "Uniqlo-like Smart Checkout on Wokwi"
description: "Rebuild the final Smart Checkout so one visible Wokwi basket action produces a multi-tag inventory snapshot, an atomic cart, and a polished customer checkout flow."
status: pending
priority: P1
effort: 52h
branch: redesign/uniqlo-wokwi-bulk-checkout
tags: [feature, embedded, backend, frontend, critical]
blockedBy: []
blocks: []
created: 2026-10-10
---

# Uniqlo-like Smart Checkout on Wokwi

## Overview

Rebuild the `main` product around basket-level RFID semantics while preserving the proven ESP32/Wokwi -> HiveMQ -> Node-RED -> Dashboard -> device-feedback stack. In `BULK` mode, the existing IR control becomes the visible "Place Basket" action: firmware snapshots six simulated garment-tag selectors, publishes two correlated inventory cycles, and Node-RED atomically reconciles unique EPCs into a ready-to-pay cart. MFRC522 remains available only in mutually exclusive `LEGACY` mode.

The simulator represents the output of a UHF/RAIN inventory reader; it does not claim that MFRC522 reads several cards simultaneously. No physical hardware is required.

## Scope Challenge

- **Existing code:** reuse MQTT/TLS/reconnect, Node-RED auth and flow structure, checkout/order history/Telegram, LCD/LED/buzzer downlink, E2E runner, evidence workflow, and weekly history.
- **Requested scope:** a Wokwi-only, Uniqlo-like bulk checkout with correct quantities, total, confirmation, attractive customer workflow, diagnostics, tests, and course evidence.
- **Complexity:** seven phases across firmware, MQTT contract, middleware state, Dashboard 2.0, atomic live evidence, tests, final-course artifacts, and release. The cross-layer change cannot be made safely as a small UI patch.
- **Selected scope:** HOLD. No real UHF hardware, payment gateway, React application, new backend service, or new RBAC system.
- **Planning mode:** DEEP with `--advice`; every phase is handover-ready and carries a mechanical Failure Protocol.

## Outcome Contract

- **Outcome:** select at least five garment tags in Wokwi, perform one visible basket action, see the correct item lines/quantities/total, confirm once, and receive one receipt plus LCD/LED/buzzer feedback.
- **Constraints:** Wokwi simulation is mandatory and sufficient; four IoT layers, uplink, downlink, automation, authentication, no committed credentials, and existing `main` robustness remain intact.
- **Non-goals:** real RF anti-collision, real payment, inventory management beyond checkout tag registry, product administration UI, multi-store support, and role-based authorization.
- **Acceptance:** replay is idempotent; add/remove tag reconciles correctly; unknown/partial/stale sessions block checkout; `BULK` and `LEGACY` never mutate one cart concurrently; two E2E runs pass within the existing 4 s ceiling.

## Target Architecture

```mermaid
flowchart LR
    S[Six Wokwi tag selectors] --> P[Place Basket / IR]
    P --> F[ESP32 inventory adapter]
    F -->|inventory cycles| M[HiveMQ TLS]
    M --> N[Node-RED validation and session state]
    N --> C[EPC registry and atomic cart reconcile]
    C --> U[Customer checkout view]
    C --> O[Operations view]
    U -->|confirm/rescan| N
    N -->|display and feedback| F
    N --> R[Receipt, history, revenue, Telegram]
    L[MFRC522] -->|LEGACY mode only| N
```

## Locked Decisions

| Decision | Contract |
|---|---|
| Simulation boundary | Wokwi emulates a UHF inventory result; documentation must not claim MFRC522 multi-tag RF |
| Basket input | Six active-low tag selector buttons toggle presence; the existing IR control is relabelled `Place Basket / IR` and starts one session |
| Stability | One Place Basket action publishes two cycles for the same captured set; cycle 2 is complete, and middleware requires a matching set before `READY_TO_PAY` |
| Identity | Every physical garment uses one 24-hex EPC; multiple EPCs may map to one SKU |
| Source of truth | Device sends EPC identity only; Node-RED owns SKU, name, and price |
| Catalog cutover | Keep UID-keyed `products.json` unchanged for legacy; bulk uses separate SKU-keyed `catalog.json` plus `tag-registry.json` |
| Correlation | Current live `bootId` plus per-MQTT-connection `connectionId`, compare-and-set `modeEpoch`, exact `sessionId` and per-boot sequence bind every mutation/confirmation |
| Modes | Per-device `BULK` and `LEGACY` are mutually exclusive; a different mode clears cart/session and advances the epoch once. Any same-mode command with current CAS, including an exact duplicate, is one safe no-op; replay of a previously mode-changing command conflicts on stale CAS |
| State authority | One persisted `deviceStates` map is canonical; retained mode/session/cart are revisioned projections and `global.carts` is removed |
| Commit boundary | Every transition carries `baseRevision`; the commit node reloads canonical state and wins only if revision/device/epoch still match. Projections and side effects originate only from that winning commit |
| Reconnect safety | A new firmware `connectionId`, offline event, or middleware bootstrap invalidates acknowledgement and aborts the current bulk basket; a ping reuses the connection ID and does not abort. Checkout remains disabled until fresh live acknowledgement and a new Place Basket session |
| Input trust | Only configured device IDs may allocate state. Dashboard mutations are internal Node-RED messages, broker `/request` mutation input is disabled, and MQTT `/checkout` is observation-only |
| State vocabulary | Persisted domain states and derived presentation states are separate enums; `CHECKOUT`, `SUCCESS`, `DEVICE_OFFLINE`, `SYSTEM_LOADING`, and `MODE_SYNCING` are UI-only states with explicit precedence over domain rendering |
| Live-run serialization | Every Phase 3/4/6 orchestrator holds the same per-device execution lease before mutation or spend; a distinct short-lived ledger mutex atomically reserves Wokwi minutes and is never held during a run |
| Evidence boundary | One exact allowlist fingerprints immutable Phase 1-6 runtime/UI/test inputs; mutable ledgers, evidence, plan metadata and Phase 7 narrative/Office dependencies are excluded to prevent circular staleness |
| Human truth gates | Student hours, demo-video publication and final page/slide visual approval remain explicit user/member attestations; automation validates schema, arithmetic and hashes but never fabricates human completion |
| UI separation | Customer and operations are separate Dashboard 2.0 workflow pages under the existing Basic Auth, not separate authorization roles |
| Branch history | `week-03` through `week-10` remain historical; implementation occurs only on `redesign/uniqlo-wokwi-bulk-checkout` |

## Phases

| # | Phase | Effort | Depends on | Status |
|---|---|---:|---|---|
| 1 | [Inventory contract and regression baseline](./phase-01-start.md) | 4h | - | Pending |
| 2 | [Inventory domain and middleware core](./phase-02-inventory-domain-and-middleware.md) | 7h | 1 | Pending |
| 3 | [Wokwi basket and device adapter](./phase-03-wokwi-basket-and-device-adapter.md) | 7h | 1, 2 | Pending |
| 4 | [Node-RED session orchestration](./phase-04-nodered-session-orchestration.md) | 8h | 2, 3 | Pending |
| 5 | [Checkout dashboard experience](./phase-05-checkout-dashboard-experience.md) | 7h | 4 | Pending |
| 6 | [End-to-end harness and atomic live evidence](./phase-06-e2e-evidence-and-deliverables.md) | 9h | 1-5 | Pending |
| 7 | [Documentation, traceability, and release hygiene](./phase-07-documentation-traceability-and-release.md) | 10h | 6 | Pending |

The 52 hours above estimate focused agent-assisted implementation and verification work, with a 10-14 hour contingency for Wokwi/cloud failures and cross-layer rework. It is not a claim that any student has fulfilled the workbook requirement of at least 60 hours per student. Only actual student time with evidence belongs in `docs/work-log.md`.

## Ownership and cross-review

| Phase | Primary owner | Cross-reviewer |
|---|---|---|
| 1. Contract/baseline | Nguyễn Hưng Khánh Tú (SV2) | Diệp Thái Khang (SV3) |
| 2. Domain core | Nguyễn Hưng Khánh Tú (SV2) | Đặng Anh Tuấn (SV1) |
| 3. Wokwi/firmware | Đặng Anh Tuấn (SV1) | Nguyễn Hưng Khánh Tú (SV2) |
| 4. Node-RED orchestration | Nguyễn Hưng Khánh Tú (SV2) | Diệp Thái Khang (SV3) |
| 5. Dashboard/UX | Diệp Thái Khang (SV3) | Nguyễn Hưng Khánh Tú (SV2) |
| 6. E2E evidence | Đặng Anh Tuấn (SV1) | Diệp Thái Khang (SV3) |
| 7. Docs/release/demo | Diệp Thái Khang (SV3) | Đặng Anh Tuấn (SV1) |

Primary ownership is proposed from the existing role table and must be confirmed by the group. Every member still cross-tests and must be able to explain all four layers; the work log records only work the named student actually performed.

## Dependencies

- Existing untracked `docs/demo-week-05.md` and `docs/demo-week-06.md` are user files and remain outside this plan's commits unless the user later asks otherwise.
- Runtime tests use the existing untracked `.env` and Keychain Wokwi token; neither may be printed, staged, or copied into evidence.
- Online black-box/E2E phases require the team's HiveMQ project, Docker, Wokwi CLI budget, and only one active Node-RED instance.

## Historical Branch Baseline

These local tips are immutable inputs to the release manifest; implementation must not rewrite them.

| Branch | Recorded tip |
|---|---|
| `week-03` | `266a84afe17d4dd0b4ce2e29efa307cb629205d8` |
| `week-04` | `7ba2721076df459a2ccc367441991dee6d54f2e0` |
| `week-05` | `7f07393fab955de47011722d98e28c56316da88a` |
| `week-06` | `d918cd8d1d79eba3d21b8613161f1245f3d28fc0` |
| `week-07` | `99f186d3a37c8dcedcd0cdc49e617803c2f8bb1c` |
| `week-08` | `a09059717ae0b651f9be9fee4fec28003d787c35` |
| `week-09` | `411439175699ce4d31dc1f30d7f22c121bbfc529` |
| `week-10` | `7b3aa1cec016117e195a0db1d1a409dc967b7777` |

## Success Criteria

- [ ] One Wokwi Place Basket action produces a correlated `inventory` session through MQTT.
- [ ] Five known EPCs, including two for one SKU, produce correct lines, `qty`, subtotals, and total.
- [ ] The same observed set never increments quantity; removing or adding a selector changes the cart exactly once.
- [ ] Unknown EPC, incomplete cycle, stale sequence, invalid payload, and inactive ingestion mode cannot reach checkout.
- [ ] Confirm is enabled only in `READY_TO_PAY` and emits exactly one order/receipt before resetting the session.
- [ ] Customer and operations pages are responsive, keyboard accessible, and usable on desktop/mobile.
- [ ] MFRC522 legacy regression, offline/no-response behavior, persistence, revenue, Telegram, and authentication remain green.
- [ ] Legacy `TC01`-`TC11` remain a separate executed regression matrix alongside bulk `B01`-`B15`, including empty-cart, duplicate window, abandonment, offline and no-response behavior.
- [ ] Two named E2E runs pass with inventory-to-ready and confirm-to-feedback latency no greater than 4000 ms.
- [ ] Final report, slides/poster, checklist, Q&A, work log, demo checklist and user-owned video/link gate are complete without rewriting historical weekly branches.
- [ ] Secret scan passes; reviewed Conventional Commit(s) are pushed without force; remote branch HEAD equals local HEAD and historical week refs remain unchanged.

## Research Basis

- [Uniqlo-like bulk checkout research](../260921-0822-smart-checkout-final/reports/research-261010-1415-uniqlo-bulk-checkout.md)
- [Original project plan](../260921-0822-smart-checkout-final/plan.md)
- `Danh_sach_58_de_tai_IoT_Ke_hoach_10_tuan_60h.xlsx`
- `Huong_dan_de_tai_51_Smart_Checkout.md`

## Red-Team Review

Final disposition on 2026-10-11: **GO / PASS from every reviewer** after the plan was amended in place.

| Reviewer | Final disposition | Contract areas closed |
|---|---|---|
| Kongming advisory | GO | Retained LWT/connection generation, stale-CAS adapter tests, credential migration, Wokwi accounting, non-circular fingerprints, executed-test receipts, student attestations and deterministic Office/PDF human review |
| Architecture | PASS | Dashboard boot/connection identity, action-specific internal schemas, inherited child leases, Phase 4 module exposure and bounded retained MQTT helper operations |
| Security | PASS | Default-off authenticated adapter, configured-device allocation boundary, current-connection LWT exception, credential-safe helpers, lease tokens, Office/PDF scanning and fail-closed fixtures |
| Verification | PASS | Shared execution lease versus ledger mutex, whole-repository baseline, explicit receipts, fixed `bulk-final` artifact and committed-HEAD release cleanliness |
| Product/release | PASS | Zero-EPC proof, immutable live-receipt reuse, human deliverable gates, staged-versus-release manifests and no tracked mutation after push |

Key review-driven amendments are locked into the phase contracts:

- `connectionId` distinguishes a same-boot reconnect from a ping and participates in acknowledgement, checkout and E2E correlation.
- Normal mutations remain `revision + 1`; only the one-shot pre-readiness `bootstrap_rebase` may advance over validated retained floors.
- Browser actions use single-use tokens; the Basic-Auth/default-off E2E adapter has separate action-specific schemas, preserves caller CAS and receives a server-only trust envelope.
- The outermost runner alone owns the device lease; nested runners validate an inherited token, while accounting takes only a short-lived ledger mutex for atomic reservation/finalization.
- Phase 1-6 evidence fingerprints only reviewed runtime/UI/test inputs. Final B/TC traceability imports hashed live receipts and cannot silently spend Wokwi minutes again.
- Office output is canonicalized and rendered under a pinned LibreOffice/font lock; exact committed PDFs pause for hash-bound human review. Student hours and the video remain user/member-owned attestations.

Accepted, explicitly documented limitations remain: shared-broker device uplinks are not cryptographically authenticated; the two Dashboard pages share one Basic Auth identity rather than RBAC; Node-RED asynchronous persistence leaves a disclosed abrupt-crash window for external receipt effects; and Wokwi simulates UHF inventory output rather than RF/anti-collision.

## Validation Log

| Check | Result |
|---|---|
| `ak plan validate plans/261010-0752-uniqlo-wokwi-bulk-checkout --json` | Valid; no schema errors |
| `ak plan status ... --json` | 7 phases, 36 tasks, 0 complete; implementation has not started |
| Base/branch check | `HEAD`, `main` and merge base equal `ef982418714f6a26a503ad494da1368b410f4826` before this plan commit |
| First-action file-table audit | 139 Create/Modify rows, 110 unique paths, every first Create absent and every first Modify present at the recorded base; 0 errors |
| Effort audit | Phase estimates sum to 52h; explicitly separate from the workbook's 60h/SV actual-time rule |
| Markdown link audit | 10 plan/research/journal Markdown files checked; 0 broken local links |
| Markdown whitespace audit | No trailing whitespace |
| Journal validation | Valid title/date/frontmatter |
| Advisory/red-team convergence | Kongming GO; architecture, security, verification and product/release PASS |

Only the ten plan/research/journal metadata files are eligible for this planning commit. Runtime implementation remains unchanged, and `docs/demo-week-05.md` plus `docs/demo-week-06.md` remain user-owned, untracked and unstaged.

## Handover

- **Status:** ready to cook after all plan validation gates remain green.
- **Handover contract:** phases contain explicit files/symbols, ordered steps, observable success criteria, mechanical verification, and a per-phase Failure Protocol. Phase 1 freezes the contract before implementation; later phases may not silently change it.
- **Next command:** `/ak:cook /Users/cena/Documents/IoT_final/plans/261010-0752-uniqlo-wokwi-bulk-checkout/plan.md --advice`

<!-- slug: uniqlo-wokwi-bulk-checkout -->
