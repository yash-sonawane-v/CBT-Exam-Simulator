# Launch Plan, Operations Guide & Decision Log — CBT Exam Simulator

**Owner & Support Lead:** Yash Sonawane (`yashsonawane0506@gmail.com`)  
**Scope:** Independent practice CBT platform for GATE (EE, EC, IN) and CAT.

---

## 1. Staged Release Plan

| Stage | Goal & Environment | Entry Criteria | Exit / Approval Gate |
| --- | --- | --- | --- |
| **Stage 1: Local Acceptance** | Localhost Vite dev/preview (`http://localhost:5173/`). Separate from any hosted student use. | All unit tests pass, `tsc -b` + `vite build` clean, EE/EC/IN/CAT papers extracted & verified. | Owner reviews screenshots/walkthrough and confirms local acceptance. |
| **Stage 2: Small Student Pilot** | Staging static host (e.g. Netlify preview branch) or controlled hosted pilot with 10–30 students. | Content permissions verified; backup/restore rehearsal passed; issue reporting tested. | Pilot feedback reviewed; zero Sev-1 data loss or timer bugs. **Owner approves any paid hosting before provisioning.** |
| **Stage 3: Public Launch** | Production URL with server-backed auth & database if multi-device student accounts are enabled. | Independent Security & Privacy Specialist sign-off + WCAG accessibility review + cost approval. | Explicit written approval from project owner before opening public access. |

---

## 2. Hosting, Storage & Expected Operating Costs

- **Prototype / Static Mode (Current Build):**
  - **Hosting:** Static bundle (`dist/`) on Netlify/Cloudflare Pages Free Tier (**\$0/month** within free bandwidth limits).
  - **Storage:** Client-side browser IndexedDB (**\$0/month**, single-browser/single-device only — NOT cross-device accounts).
- **Production Multi-Device Hosted Mode (Planned for Public Launch if cross-device sync is desired):**
  - **Frontend CDN:** Netlify / Vercel / Cloudflare Pages (**\$0–\$20/month**).
  - **Auth + Relational DB (Postgres / Supabase):** Supabase / Neon / Managed Postgres (**\$0 free tier for pilot → ~\$25/month Pro**).
  - **PDF Object Storage (R2 / S3):** ~\$0–\$5/month for PYQ PDFs.
  - **Approval Rule:** Zero paid services are provisioned without prior owner sign-off.

---

## 3. Security, Privacy & Content Governance

- **Mandatory Pre-Launch Dependency:** Have a qualified independent security/privacy specialist review authentication, session cookies/tokens, PDF upload sanitization, and student PII handling before public launch.
- **Prototype Boundary:** Current local demo profiles are clearly labeled `LOCAL DEMO` / `Local Browser Demo Profile` and do not claim production authentication or cross-device persistence.
- **Content Licensing & Permissions:** Before public distribution, confirm redistribution/hosting rights for all third-party PDFs (e.g., Cracku-watermarked CAT PDFs) or replace with original/officially licensed papers and official IISc/IIT/IIM public releases.
- **Data Retention:** Local browser data remains until cleared by the user; for hosted pilot/prod, define 12–24 month attempt retention and self-service account deletion.

---

## 4. Backup, Restoration Rehearsal & Rollback Plan

1. **Backup Rehearsal:** Go to **Settings → Export Full Backup (.json)**, download the archive, clear IndexedDB or open a fresh browser profile, and run **Settings → Import Backup (.json)** to verify questions, papers, attempts, and profiles restore completely.
2. **Rollback Plan:**
   - Static/CDN deploy: Instant 1-click rollback to previous immutable Netlify deployment snapshot.
   - Database migrations (future hosted DB): Keep additive forward migrations and pre-deploy automated `pg_dump` snapshot.
3. **Incorrect Question Reporting:** Students report errors via **Results & Analytics → Report**; reports land in **Editorial Admin → Reported Questions** for resolution or paper withdrawal (`Withdraw` keeps historical attempt records intact).

---

## 5. Accessibility & Support Operations Guide

- **Accessibility:** Semantic form labels, zoomable diagrams, KaTeX math rendering, responsive laptop layouts, keyboard navigation supported outside Strict Mouse-First CBT mode, and explicit `Escape` modal dismissal. Schedule a formal WCAG 2.1 AA screen-reader/keyboard audit before public launch.
- **Support Channels:** `yashsonawane0506@gmail.com`, LinkedIn, and Instagram links in the application footer and About page.

---

## 6. Decision Log & Unresolved Questions

| Date | Topic | Decision / Assumption | Status |
| --- | --- | --- | --- |
| 2026-12-26 | `GATE 2K27` Folder | Excluded `ApplicationForm (2).pdf`, `Best GATE 2027 Free Resources - EE.pdf`, and `Higher Engineering Mathematics - BS Grewal .pdf` from PYQ catalog. | Resolved |
| 2026-12-26 | `GATE-INST-2023` Filename | Mapped `INST` filename prefix inside `GATEPYQ/INPYQ` to official GATE branch code `IN` (Instrumentation Engineering). | Resolved |
| 2026-12-26 | Draft Isolation | Only `editorialStatus === 'published'` papers appear in the Student Past Papers catalog; drafts/reviewed/archived remain in Editorial Admin. | Resolved |
| 2026-12-26 | Cracku CAT PDFs & Scanned 2021 PDFs | Third-party ligature gaps and 0-text scanned PDFs (`GATE-EE-2021`, `GATE-EC-2021`, `GATE-IN-2021`) require editorial review/OCR before publication; licensing clearance needed before public hosting. | Open (Launch Blocker) |
| 2026-12-26 | Security & Privacy Specialist Review | Required before public launch with hosted student accounts. | Open (Launch Blocker) |
