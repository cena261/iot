---
title: Plan Uniqlo-like Wokwi bulk checkout
date: 2026-10-11
summary: Defined and red-teamed the Wokwi-only bulk inventory redesign before implementation.
---

# Plan Uniqlo-like Wokwi bulk checkout

## What happened

The project direction changed from additive one-UID scans to a Wokwi-only simulation of basket-level UHF inventory. The planning session inspected the current firmware, MQTT, Node-RED, Dashboard, tests, course workbook requirements, historical week branches, and the accepted research report. A new branch, `redesign/uniqlo-wokwi-bulk-checkout`, was created from the recorded `main` commit without touching implementation code or the user's untracked demo notes.

The implementation plan was decomposed across contract, domain logic, Wokwi controls, Node-RED orchestration, customer/operations UX, transactional E2E evidence, and final course deliverables. Kongming reviewed every phase. Four independent red-team reviews then found cross-layer gaps around reconnect safety, commit-time compare-and-set, MQTT trust boundaries, E2E locking, false-pass-resistant evidence, final-course artifacts, and remote release verification.

## Decisions

- Wokwi emulates the output of a UHF/RAIN inventory session; it does not claim that MFRC522 reads several tags simultaneously.
- Bulk inventory reconciles a complete EPC set atomically; MFRC522 remains a mutually exclusive legacy path.
- A per-boot ID plus a per-MQTT-connection ID distinguishes ping, reboot and same-boot reconnect; a reconnect aborts the payable bulk session and requires a fresh Place Basket action.
- Dashboard mutations and post-checkout side effects stay internal to Node-RED; broker topics are observations/device uplinks, not authorization boundaries.
- Canonical mutations use commit-time CAS, a configured device allowlist, bounded schemas, and side effects emitted only after the winning commit. The default-off authenticated test adapter preserves caller-supplied CAS so stale/conflict behavior remains testable.
- Phase 3, 4 and 6 entry points share one per-device execution lease; crash-safe budget accounting uses a separate short-lived ledger mutex and atomic reservation.
- Live evidence uses an exact non-circular Phase 1-6 fingerprint and publishes a complete redacted artifact set atomically. Final traceability imports immutable live receipts rather than rerunning Wokwi.
- Course artifacts remain honest human gates: members attest their own actual hours, the user supplies the video, and canonical Office/PDF renders pause for hash-bound visual review.
- Historical week branches and the existing untracked demo notes remain unchanged.

## Verification and review

`ak plan validate` reported the seven-phase plan valid before and after red-team amendments. Kongming's final review returned GO. Architecture, security, verification, and product/release reviewers supplied evidence-backed changes covering reconnect identity, one-shot bootstrap rebase, state vocabulary, credential-safe helpers, cross-entry locks, false-pass-resistant receipts, Office determinism, whole-branch manifests and post-push cleanliness; their final dispositions are recorded in the plan before commit.

## Next steps

Implement the accepted plan in phase order with `/ak:cook`, stopping at each mechanical gate and using the documented Failure Protocol. Student members must record their own actual hours and evidence; planning estimates are not substitutes for the course requirement of at least 60 hours per student.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
