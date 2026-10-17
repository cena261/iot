---
phase: 2
title: "Hardware BOM and enclosure design"
status: pending
priority: P1
effort: "8h"
dependencies: []
---

# Phase 2: Hardware BOM and enclosure design

## Goal

Produce a buildable (but not purchased) hardware design for a Uniqlo-style RFID checkout station. It must satisfy the lecturer's request: "every device with full specification, standard, type, supplier and market price, including the power supply, power switch and how many screws of which type".

## Context

- **Real reference:** Uniqlo kiosks place a UHF antenna at the opening of a radio-shielded box, so only tags inside the basket are read.
- **Mapping from the Wokwi model to real parts:**
  - the 6 tag selector buttons stand for the output of a UHF reader (module R200, EPC Gen2 / ISO 18000-6C, UART, about 60 tags/s, 25–55 USD);
  - the IR button stands for a diffuse IR presence sensor;
  - MFRC522 is LEGACY only and is **not** part of the real station.
- **Already known from brainstorm:**
  - UHF paper labels with Impinj Monza or NXP UCODE chips cost 1,200–3,500 VND each.
  - SparkFun M6E Nano is retired. Do not select it.
- **Output language:** Vietnamese (deliverable for the Vietnamese report).

## Files to Create / Modify

- Create: `docs/hardware/bom.csv` (source of truth, one row per line item)
- Create: `docs/hardware/bom.md` (readable table, power budget, band, wiring, screw schedule)
- Create: `docs/hardware/enclosure.svg` (top + front view with numbered mount points)

## Tasks

### Task 2.1 — Resolve the legal UHF band in Vietnam
- **Goal:** the reader variant chosen is legal in Vietnam.
- **Steps:**
  1. Web-search for the current Vietnamese circular on short-range radio devices that covers RFID 860–960 MHz. Example queries:
     - `thông tư thiết bị vô tuyến điện cự ly ngắn RFID 920 923 MHz`
     - `quy định băng tần RFID UHF Việt Nam`
  2. Open the official text, from mic.gov.vn, vbpl.vn, chinhphu.vn or thuvienphapluat.vn. Record: circular number, allowed band(s), max power (EIRP/ERP).
  3. Write section `## Băng tần UHF tại Việt Nam` in `docs/hardware/bom.md`, containing those three facts and the URL.
- **Success criteria:** the section cites an official source and states the band used by the selected reader.
- **Verify:** `grep -A6 '## Băng tần UHF tại Việt Nam' docs/hardware/bom.md | grep -Ec 'https?://'` prints a number ≥ 1.

### Task 2.2 — Build the BOM CSV
- **Goal:** every physical part is listed with real sourcing data.
- **Target file:** `docs/hardware/bom.csv`
- **Header (exact):**
  ```
  id,group,item,model,key_specs,standard_interface,supplier,url,qty,unit_price_vnd,price_date,note
  ```
- **Steps:**
  1. Add rows for at least these groups:
     - **control:** ESP32-DevKitC-32E.
     - **rfid:** R200 UHF module in the band from Task 2.1; UHF antenna (circular polarisation, SMA); SMA pigtail cable; UHF labels (qty 10).
     - **sensor:** diffuse IR sensor, e.g. E18-D80NK.
     - **ui:** LCD1602 with I2C backpack (PCF8574, address 0x27); green and red 5 mm LEDs; 220 Ω resistors; active or passive buzzer; 16 mm illuminated momentary push button (Confirm).
     - **power:** 5 V 3 A adapter; DC barrel jack 5.5×2.1 mm panel mount; rocker power switch (e.g. KCD1); fuse holder + 2 A fuse; wires.
     - **mechanical:** enclosure panels; aluminium shielding sheet or tape; M3 brass standoffs; M3 screws; M3 nuts; antenna screws.
  2. Take each price from a real listing. Prefer Vietnamese shops (hshop.vn, thegioiic.com, icdayroi.com, nshop.com.vn, shopee.vn). Use AliExpress/LCSC only when the part is not sold locally.
  3. For a USD price, convert with the Vietcombank sell rate of the price date, and put `USD x.xx @ rate` in `note`.
  4. Mechanical quantities must equal the counts produced in Task 2.5. Fill them after Task 2.5, or revisit this file then.
- **Success criteria:** no row has an empty `supplier`, `url`, `qty`, `unit_price_vnd` or `price_date`.
- **Verify:** run
  ```
  python3 -c "import csv;r=list(csv.DictReader(open('docs/hardware/bom.csv')));bad=[x['id'] for x in r if not all(x[k].strip() for k in ('supplier','url','qty','unit_price_vnd','price_date'))];print('rows',len(r),'bad',bad)"
  ```
  The output must contain `bad []` and a row count ≥ 20.

### Task 2.3 — Power budget
- **Goal:** justify the adapter rating.
- **Target file:** `docs/hardware/bom.md`, section `## Ngân sách công suất`.
- **Steps:**
  1. For every powered part, list: supply voltage, typical current, peak current, and the datasheet URL. Parts: ESP32 Wi-Fi TX peak, R200 at its max RF power, LCD backlight, IR sensor, buzzer, LEDs.
  2. Sum the peak currents. Show `margin = adapter_A / peak_A`. The margin must be ≥ 1.5. If it is not, change the adapter row in the CSV.
- **Verify:** `grep -c 'margin' docs/hardware/bom.md` prints a number ≥ 1.

### Task 2.4 — Real-hardware wiring
- **Goal:** document how the real parts connect. This differs from Wokwi.
- **Target file:** `docs/hardware/bom.md`, section `## Đấu nối phần cứng thật`.
- **Steps:**
  1. Table columns: part pin, ESP32 GPIO, supply voltage, logic level, note. The ESP32 GPIOs are 3.3 V and not 5 V tolerant.
  2. Use ESP32 UART2 (GPIO16 RX2 / GPIO17 TX2) for the R200. Check the R200 logic level in its datasheet; if it is 5 V TTL, add a level shifter row to the CSV.
  3. Keep LCD (21/22), LEDs (25/26), buzzer (27), Confirm (32) and IR (33) as in `docs/wiring.md`.
  4. Resolve every 5 V logic line:
     - **LCD1602 + PCF8574 backpack on 5 V:** its pull-ups take SDA/SCL to 5 V. Add an I2C level shifter (e.g. BSS138 4-channel) row to the CSV, or document removing the backpack pull-ups.
     - **E18-D80NK:** the output is NPN open-collector. Document a pull-up to 3.3 V (the ESP32 internal pull-up or 10 kΩ), never to 5 V.
     - **R200:** as in step 2.
  5. State explicitly that the 6 selector buttons and the MFRC522 exist only in Wokwi.
- **Verify:**
  - `grep -c 'GPIO16\|GPIO17' docs/hardware/bom.md` prints a number ≥ 2.
  - `grep -ci 'level shifter\|pull-up' docs/hardware/bom.md` prints a number ≥ 2.

### Task 2.5 — Enclosure drawing and screw schedule
- **Goal:** a dimensioned drawing from which every screw is counted.
- **Target files:** `docs/hardware/enclosure.svg`, plus `docs/hardware/bom.md` section `## Bảng ốc vít`.
- **Steps:**
  1. Draw two views in the SVG:
     - **Top view:** basket cavity about 450×350 mm, with the antenna centred under the opening.
     - **Front view:** control panel with LCD, Confirm button, LEDs, power switch and DC jack.
     Label dimensions in mm.
  2. Mark every fastening point as `<circle class="mount" data-screw="M3x8" .../>` (or the correct size). Use one element per screw, with a numbered `<text>` label.
  3. In `bom.md`, write the screw schedule table under `## Bảng ốc vít`. Columns, in this order: `Loại ốc` (exactly the `data-screw` value, e.g. `M3x8`), `Đầu ốc`, `Số lượng`, `Dùng để`. Quantities must equal the per-type count of `data-screw` attributes in the SVG.
  4. Update the mechanical rows in `bom.csv` to the same quantities.
- **Success criteria:** the SVG, the screw table and the CSV agree.
- **Verify:** run
  ```
  python3 -c "
  import re,collections,csv
  svg=collections.Counter(re.findall(r'data-screw=\"([^\"]+)\"',open('docs/hardware/enclosure.svg').read()))
  md=open('docs/hardware/bom.md').read().split('## Bảng ốc vít',1)[1].split('\n## ',1)[0]
  tab={c[0]:int(c[2]) for c in (list(map(str.strip,l.strip('|').split('|'))) for l in md.splitlines() if l.startswith('|')) if len(c)>=3 and c[2].isdigit()}
  print('svg',dict(svg),'table',tab,'MATCH' if svg and dict(svg)==tab else 'MISMATCH')"
  ```
  The output must end with `MATCH`.

### Task 2.6 — Readable BOM table, total and commit
- **Goal:** a presentation-ready `bom.md`.
- **Steps:**
  1. Render `bom.csv` into a Markdown table in `bom.md`, grouped by `group`.
  2. Add a final row `Tổng cộng` equal to the sum of qty × unit_price_vnd.
  3. Run `git add docs/hardware`, then `bash scripts/secret-scan.sh` (it must print `SECRET_SCAN_OK`), then `git commit -m "docs(hardware): add UHF checkout station BOM and enclosure design"`.
- **Verify:** run
  ```
  python3 -c "import csv;print(sum(int(r['qty'])*int(r['unit_price_vnd']) for r in csv.DictReader(open('docs/hardware/bom.csv'))))"
  ```
  The printed integer must appear in the `Tổng cộng` row of `bom.md` (thousands separators allowed).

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
