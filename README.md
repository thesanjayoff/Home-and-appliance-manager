# Veedu (வீடு)

Private, encrypted, offline-first home and appliance manager for Indian households in **English** and **Tamil (தமிழ்)**.

> **Branding:** The app name lives in a single config constant ([`src/config.ts`](src/config.ts) → `APP_CONFIG.name` / `APP_NAME` / `APP_NAME_TA`). Edit it once to rename the entire application.

> **Important disclaimer:** Veedu records what your paperwork says. It never states that a repair or replacement is legally covered by warranty, never submits claims anywhere, and does not provide legal advice on consumer rights. Always verify warranty terms, exclusions, bill due dates, and disposal rules directly with the brand, official portal, or a qualified professional.

## Why PWA (offline-first cross-platform stack)?

Veedu is built with **React 19 + TypeScript + Vite 6 + Dexie (IndexedDB) + Web Crypto API (AES-256-GCM / PBKDF2-SHA256) + Service Worker PWA**:

- **Zero ads, zero telemetry, zero third-party SDKs:** Runs completely on-device with strict Content Security Policy (`connect-src 'self'`).
- **One codebase for Android, iOS, and desktop:** Fast offline install, `capture="environment"` camera capture, on-device OCR via lazy-loaded `tesseract.js`, QR code generation (`qrcode`), PDF generation (`jspdf` + `jspdf-autotable`), and Excel/CSV support (`xlsx`).
- **Honest notification reliability trade-off:** Browsers and aggressive OEM battery savers (MIUI/HyperOS, ColorOS, One UI, Funtouch OS) can pause background web timers. Veedu mitigates this in two ways:
  1. Built-in OEM battery-restriction guidance inside **Care → Reminders**.
  2. One-tap **RFC 5545 iCalendar (`.ics`) export** with `SEQUENCE` updates, `STATUS:CANCELLED` tombstones, and `VALARM` alerts so reminders run natively in OS calendar apps offline.
  3. The app can later be wrapped with Capacitor for native Android `AlarmManager` exact alarms and hardware keystore if desired.

## Quick Start

```bash
pnpm install
pnpm dev       # local dev server (demo 80-item household loads automatically on first run)
pnpm test      # full Vitest unit test suite (42 tests across 8 files)
pnpm evaluate  # reproducible automated evaluation & 2,000-item CSV benchmark
pnpm build     # typecheck + production bundle
```

## Architecture & Data Model

```
packages/
├── reminder-engine/   # Reusable zero-dependency reminder engine (@veedu/reminder-engine)
└── tariff-engine/     # Reusable slab-based electricity tariff estimator (@veedu/tariff-engine)
src/
├── config.ts          # Single source of truth for APP_NAME, storage keys, limits
├── types.ts           # Full domain model (locations, items, docs, warranties, AMCs, logs, handovers, boxes, sync)
├── db/
│   ├── crypto.ts      # AES-256-GCM field/blob encryption, PBKDF2 app lock + separate valuables lock, encrypted backups
│   ├── db.ts          # Dexie IndexedDB schema (18 tables)
│   ├── repo.ts        # Encrypted CRUD, soft delete/restore, audit log, auto-backup snapshots
│   └── demo.ts        # Fictional 80-item Indian household (Chennai Home, Parents' Home, Rental Flat 3B)
├── lib/
│   ├── warranty.ts    # Start rules (purchase/install/custom), component/lifetime/override, derivation display
│   ├── service.ts     # AMC promised-vs-delivered tracker, calm repeat-failure detection
│   ├── claimKit.ts    # Bilingual cover message, WhatsApp/email links, PDF claim kit
│   ├── ocr.ts         # EXIF-stripping image compression, faded thermal receipt detector & contrast boost, parsers
│   ├── qr.ts          # QR payloads & printable HTML sheet for rooms, boxes, and items
│   ├── notifications.ts # Digest builder, quiet hours, local notification preview, OEM battery tips, .ics feed
│   ├── templates.ts   # Chore templates ("check your manual"), checklists, starter brand directory
│   ├── decisions.ts   # Repair-vs-replace comparison, cost of ownership, LPG refill cycle estimator
│   ├── handover.ts    # Move-in/out SHA-256 integrity hash + handover/insurance PDF generators
│   ├── sharing.ts     # Roles (owner/editor/viewer), category visibility, field-level sync merge + append-only logs
│   ├── ai.ts          # Opt-in only (OFF by default): redaction, prompt-injection defense, grounded lookup
│   ├── csv.ts         # Homebox CSV import/export, generic CSV field mapping, Excel (.xlsx)
│   ├── voice.ts       # Web Speech API bilingual (en-IN / ta-IN) item note parser
│   └── security.ts    # Sanitization, upload magic-byte & size checks, formula-safe CSV, 256-bit share tokens
├── i18n/              # English (en.json) and Tamil Unicode (ta.json) translations
├── components/        # Layout shell, LockScreen, ItemFormModal (OCR side-by-side confirmation)
└── pages/             # HomePage, ItemsPage, ItemDetailPage, CarePage, ToolsPage, SettingsPage
```

## Shared Reminder Engine API (`@veedu/reminder-engine`)

Designed for reuse across apps (such as vehicle logs and home managers) with zero external dependencies:

- `computeReminderState(reminder, ctx)` — supports `date`, `usage`, and `both` (whichever comes first), snooze, escalation levels (`0–3`), and remaining usage estimation.
- `rescheduleAfterCompletion(reminder, { completedDate, completedUsage })` — reschedules from the **actual** completion date/usage; disables one-off reminders.
- `skipReminder(reminder, reason, today)` — records skip reason and advances recurring schedules.
- `snoozeReminder(reminder, days, today)` — enforces `maxSnoozes` on important reminders.
- `adjustForQuietHours(day, hour, quiet)` / `isWithinQuietHours(hour, quiet)` — shifts overnight alerts to waking hours.
- `buildNotificationPlan(reminders, ctx, options)` — concrete notification schedule across a horizon with post-due escalations.
- `buildDigest(reminders, ctx, 'daily' | 'weekly')` — grouped overdue / due / upcoming household digest.
- `generateICalFeed(reminders, ctx, options)` — RFC 5545 `.ics` with UTF-8 75-octet folding, `VALARM`s, `SEQUENCE`, and `STATUS:CANCELLED`.

## Privacy & Security Design

Aligned with India's Digital Personal Data Protection (DPDP) Act principles:

- **Local encryption at rest:** Sensitive fields (`serialNumber`, `gstNumber`, `notes`, `ocrText`) are encrypted with **AES-256-GCM** in IndexedDB.
- **App lock & separate Valuables lock:** Optional PIN wraps the master key via **PBKDF2-SHA256 (310,000 iterations)**. Jewellery & Valuables can use an independent lock PIN.
- **Photo metadata stripping:** All captured/uploaded images are re-encoded on canvas to strip EXIF/GPS location tags by default, compressed for long-term storage, and screened for low-contrast thermal receipts.
- **Untrusted input hardening:** Magic-byte validation for PDF/JPEG/PNG uploads, file size caps, HTML/SVG/script blocking, CSV formula-injection neutralization, and prompt-injection filtering on pasted document text.
- **Share links:** Generated with 256-bit random hex tokens, explicit expiry timestamps, and one-tap revocation in Settings.
- **Opt-in AI (off by default):** Personal identifiers (GSTIN, phone, email, long numbers) are redacted before lookup; structured database records answer dates and amounts.
- **Data safety:** Soft delete with undo toast and recycle bin, automatic local snapshots, encrypted `.json` backups with SHA-256 checksums, one-tap export, and permanent wipe.

## Evaluation Results

### Automated (verified in CI / locally)

| Area | Result | Command |
|---|---|---|
| Unit test suite | **42/42 passed** (8 test files) | `pnpm test` |
| Shared reminder engine | **11/11 passed** (date/usage/both, reschedule, skip, quiet hours, escalation, digest, iCal) | `pnpm test` |
| Shared tariff engine | **4/4 passed** (TN LT-IA slabs, custom flat rate, marginal energy estimate) | `pnpm test` |
| Warranty rule matrix (synthetic) | **30/30 passed** (purchase, install, custom, component, lifetime) | `pnpm evaluate` |
| Crypto, locks, backup & security | **7/7 passed** (AES-GCM, PBKDF2, valuables lock, magic bytes, CSV injection, share tokens) | `pnpm test` |
| 80-item demo seed, soft delete & restore | **Passed** (encrypted serials, missed AMC visit, repeat repair, full bundle restore) | `pnpm test` |
| Homebox CSV 2,000-item round-trip | **23 ms** (2,000/2,000 items preserved) | `pnpm evaluate` |

### Field Studies (Not yet run — requires human participants)

To keep reporting honest, the following field evaluations from the project specification are documented as **open protocols** and are **not claimed as completed**:

1. **200 real Indian invoices, warranty cards & nameplates** (including Tamil, faded thermal receipts, handwritten items) — field accuracy & capture-time study.
2. **30 real warranty cards & contracts** — independent reviewer confirmation of computed end dates.
3. **5-phone, 30-day reminder delivery trial** — testing OEM battery optimization, Do Not Disturb, restarts, and 3 external calendar apps.
4. **10-household claim kit usability study** — time to assemble documents and service centre acceptance.
5. **20 real appliance repair-vs-replace cases** — agreement/disagreement against 3 technicians or experienced households.
6. **10-household 3-month field study** (Tamil & English) — longitudinal usage and drop-off analysis.

## Known Limits

- Tesseract OCR requires downloading language data on first real-image scan if not already cached; in strictly offline first-run environments without pre-cached traineddata, OCR falls back gracefully to manual entry with side-by-side image viewing.
- Built-in electricity tariffs cover Tamil Nadu LT-IA and LT-V reference slabs plus a custom flat rate; verify current rates on your utility bill.
- Multi-device end-to-end encrypted sync provides deterministic field-level conflict merging and append-only log union, while transport/relay hosting is intentionally left pluggable so no data is routed through third-party servers by default.
