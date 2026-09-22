---
phase: 9
title: "W10 final deliverables"
status: skipped
priority: P1
effort: "2h"
dependencies: [8]
branch: week-10
---

# Phase 9: W10 final deliverables

<!-- Updated: Red-team 2026-09-21 - grader credential and grader run instructions, demo checklist without Wokwi CI runs, video row check, agent-hours vs 60h note, tagged e2e -->

## Trạng thái thực tế (2026-09-22)

Nhóm quyết định bỏ phase này và sang thẳng phase 10. Chỉ **Task 9.1** được thực
hiện: hồi quy cuối (unit 26 / middleware 15 / dashboard 7 / e2e-assert 9 đều
không lỗi, `./scripts/e2e.sh --tag w10 --runs 2` đạt), minh chứng `evidence/w10-*`
và số liệu trong `docs/e2e-results.md` đã commit. Cũng trong lần này nhóm đổi
sang tài khoản Wokwi thứ ba và đặt lại ngân sách phút.

Các task còn lại **không làm**: 9.1b (credential chấm bài), 9.2 (checklist
deliverable, chuẩn bị hỏi đáp, nhật ký công việc, checklist ngày demo), 9.3
(báo cáo `.docx` và slide `.pptx`), 9.4 (báo cáo tuần 10 và commit tài liệu).

Hệ quả cần biết: hai mục **bắt buộc** trong sheet "Checklist Deliverables" của
workbook chưa có file nộp — mục 9 *Báo cáo kỹ thuật* (bản Markdown đã có ở
`docs/report/bao-cao-ky-thuat.md`, chưa xuất ra `.docx`) và mục 10
*Slide/Poster tổng kết* (chưa có).

## Goal

Everything needed on final-demo day is ready: a green final regression, the final technical report (`.docx`), a slide deck (`.pptx`), a deliverables checklist that maps all 12 workbook items to files, individual Q&A preparation covering all four layers, a per-member work-log template, and a demo-day checklist.

## Workbook W10 row

2h final regression; 2h live demo; 2h presentation, individual Q&A, finish report. Deliverables: live demo, simulation project, source, report, video, slide/poster, per-member Q&A. Pass = simulation + all 4 layers; hardware only bonus.

## File inventory

| Action | Path | Content |
|---|---|---|
| Create | `docs/deliverables-checklist.md` | the 12 rows of sheet "Checklist Deliverables" → file/evidence path → status; row 7 includes "Cách giảng viên chạy mô phỏng" (clone, `cp .env.example .env`, fill the grader credential received out of band, `./scripts/test-firmware.sh …` or VS Code Wokwi); rows 7/8 video = link/path or `CHỜ NHÓM QUAY` |
| Modify | `.env.example` | `HIVEMQ_GRADER_USER=`, `HIVEMQ_GRADER_PASS=` |
| Create | `docs/qa-preparation.md` | ≥ 30 likely questions with short answers, grouped by layer (Sensing, Network, Middleware, Application) + cross-cutting (security, testing, limitations); a section per member for their primary area and the other three layers |
| Create | `docs/work-log.md` | template table per member: week, date, task, hours, evidence link; totals row (target ≥ 60 h each); note that members fill it honestly, and that the plan's `effort` (agent execution hours) is not the workbook's 60 h/student requirement |
| Create | `docs/demo-checklist.md` | day-before and 30-minutes-before steps: only the demo machine runs Node-RED; `.env` present; `./scripts/middleware.sh up`; `./scripts/mqtt-smoke.sh`; `npm run test:middleware` (no Wokwi minutes used); `curl` 401 checks on `/flows` and `/dashboard`; dashboard login; phone hotspot fallback; video file ready; HiveMQ console closed (it shows the host) |
| Create | `deliverables/bao-cao-ky-thuat.docx` | from `docs/report/bao-cao-ky-thuat.md` |
| Create | `deliverables/slides-smart-checkout.pptx` | ~12 slides: bài toán, kiến trúc 4 tầng, phần cứng/mô phỏng, MQTT, Node-RED rules, dashboard, kết quả test + latency, demo, hạn chế & hướng phát triển, phân công |
| Create | `docs/weekly/week-10.md` | weekly report |

## Tasks

### Task 9.0 — Pre-phase scout
- **Steps:** `git switch week-09 && git switch -c week-10`; read `docs/test-report.md`, `docs/report/bao-cao-ky-thuat.md`.
- **Verify:** `test -s docs/report/bao-cao-ky-thuat.md && echo REPORT_DRAFT_OK` prints `REPORT_DRAFT_OK`.

### Task 9.1 — Final regression
- **Verify:** `npm run test:unit && npm run test:middleware && npm run test:dashboard && npm run test:e2e-assert` print `# fail 0` each; `./scripts/e2e.sh --tag w10 --runs 2` prints `E2E_OK|tag=w10|runs=2`. Update `docs/e2e-results.md` with a W10 section if numbers changed.

### Task 9.1b — USER ACTION GATE: grader credential
- **Steps:** ask the user to create HiveMQ credential `n18-grader` (Publish + Subscribe; free tier cannot restrict it to `smartcheckout/checkout01/#`, so it is time-limited by deleting it after grading; charset `A-Za-z0-9_-`), store it in `.env` as `HIVEMQ_GRADER_USER`/`HIVEMQ_GRADER_PASS`, hand it to the instructor out of band only, and plan to delete it (and rotate `n18-checkout01`) after grading; record the planned revoke date in `docs/deliverables-checklist.md`. Reply "done".
- **Verify:** `grep -Eq '^HIVEMQ_GRADER_USER=[A-Za-z0-9_-]+$' .env && grep -Eq '^HIVEMQ_GRADER_PASS=[A-Za-z0-9_-]{24,}$' .env && echo GRADER_OK` prints `GRADER_OK`; `./scripts/secret-scan.sh` prints `SECRET_SCAN_OK`.

### Task 9.2 — Checklists and preparation docs
- **Steps:** write `docs/deliverables-checklist.md`, `docs/qa-preparation.md`, `docs/work-log.md`, `docs/demo-checklist.md`. Mark the video and hardware rows as user-owned (hardware = optional bonus, not planned).
- **Verify:** `grep -c '^| ' docs/deliverables-checklist.md` prints ≥ 13 (header + 12 rows); `grep -c -E 'CHỜ NHÓM QUAY|\.mp4|youtu|drive\.google' docs/deliverables-checklist.md` prints ≥ 1; `grep -c 'Cách giảng viên chạy mô phỏng' docs/deliverables-checklist.md` prints ≥ 1; `grep -c '^### ' docs/qa-preparation.md` prints ≥ 30.

### Task 9.3 — Report `.docx` and slides `.pptx`
- **Steps:** use the installed Office document skills (`anthropic-skills:docx` for the report, `anthropic-skills:pptx` for the slides; read each skill's instructions first). Content comes only from committed docs and evidence images. Vietnamese with correct diacritics.
- **Verify:** `test -s deliverables/bao-cao-ky-thuat.docx && test -s deliverables/slides-smart-checkout.pptx && echo OFFICE_OK` prints `OFFICE_OK`; `unzip -l deliverables/slides-smart-checkout.pptx | grep -c 'ppt/slides/slide'` prints ≥ 10.

### Task 9.4 — Weekly report, commit, push
- **Steps:** `docs/weekly/week-10.md`; README status table all weeks done; `git add -A` → `./scripts/secret-scan.sh` (also scans the `.docx`/`.pptx` XML) → commits `docs: add final checklists and Q&A preparation`, `docs: add final report and slides`; push `week-10`.
- **Verify:** `./scripts/secret-scan.sh` prints `SECRET_SCAN_OK`; `git ls-remote --heads origin week-10` prints one line.

## Dependency map

- Needs phase 8. Blocks phase 10.

## Risks

- Office skills unavailable in the executor's runtime → STOP and report (Failure Protocol); do not hand-write OOXML.

## Security

- Report and slides must not include credentials, hostnames of the HiveMQ cluster, or screenshots of `.env`.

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
