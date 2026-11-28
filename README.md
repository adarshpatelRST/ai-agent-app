# AgentHub — Executive AI Agent Suite

A calm, executive-grade single-page application demonstrating **5 autonomous AI agents** powered by the official `@google/genai` SDK, structured JSON outputs (`responseSchema`), Zod validation, and real-time Server-Sent Events (SSE) execution traces.

---

## Architecture Overview

- **Monorepo**:
  - `/server` — Node.js (v20+), TypeScript (strict), Express, Multer, Zod, `@google/genai`
  - `/client` — React 19, Vite, TypeScript (strict), Tailwind CSS v4, Framer Motion, Recharts, Lucide icons
- **Shared Agent Engine (`server/src/agents/BaseAgent.ts`)**:
  - Implements a reusable `reason → act → observe` loop (up to 8 iterations).
  - Streams typed SSE events (`thought`, `tool_call`, `tool_result`, `final`) live to the UI.
  - Enforces strict Zod validation on all inputs, tool arguments, and final structured verdicts.
  - **`DEMO_MODE=true` Fail-Safe**: If `GEMINI_API_KEY` is omitted, Demo Mode is toggled on, or a live Gemini call fails/times out, `BaseAgent` gracefully falls back to deterministic local tool execution with realistic step timing so live executive presentations never break on stage.

---

## Quick Start

1. **Install dependencies** (from the repository root):
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Edit `.env`:
   - `GEMINI_API_KEY` — Your Google Gemini API key (leave empty to run purely in resilient Demo Mode)
   - `GEMINI_MODEL` — Defaults to `gemini-3-flash-preview`
   - `PORT` — Backend API port (default `3001`)
   - `DEMO_MODE` — `true` enables automatic fallback on API errors/timeouts

3. **Run both server and client with one command**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001/api/health`

4. **Typecheck & Production Build**:
   ```bash
   npm run typecheck
   npm run build
   ```

---

## Hosting on GitHub Pages (Static Demo)

A GitHub Actions workflow is included at `.github/workflows/deploy-pages.yml` and Vite is configured with `base: './'`. When hosted without the Node backend (such as on GitHub Pages), the frontend automatically activates `staticDemoEngine` in the browser so all 4 journeys, uploaded-file inspection, and the Admin Console in-memory audit trail work interactively:

1. Push to GitHub (`master` or `main`):
   ```bash
   git add .
   git commit -m "Deploy AgentHub to GitHub Pages"
   git push origin master
   ```
2. On GitHub, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Wait ~1 minute for the **Deploy AgentHub to GitHub Pages** workflow to finish — your live demo URL will be:
   `https://adarshpatelrst.github.io/ai-agent-app/`

---

## API Endpoints

- `GET /api/health` — Returns API status, configured Gemini model, and registered agent metadata.
- `GET /api/agents/:agentId/sample` — Returns bundled sample datasets for the requested agent.
- `POST /api/agents/:agentId/run` — Executes the agent and streams SSE events (`Content-Type: text/event-stream`). Supports JSON payloads and `multipart/form-data` file uploads (for Document Verification).

---

## 5-Minute CXO Live Demo Script

Use this pacing guide when presenting **AgentHub** to executive leadership (~1 minute per agent):

1. **Document Verification Agent (0:00 – 1:00)**
   - *Action*: Open **Document Verification Agent**, select **Suspicious Altered Supplier Invoice**, and click **Run Agent**.
   - *Talking Point*: *"Instead of blind OCR, watch the agent inspect PAN/GST checksums, catch an impossible calendar date (`2027-02-30`), detect Photoshop re-encoding, and block a ₹6.45L fraudulent payout in four seconds with a full compliance audit table."*

2. **Inventory Stock Reminder Agent (1:00 – 2:00)**
   - *Action*: Switch to **Inventory Stock Reminder**, keep **All Warehouses (25 SKUs)** selected, click **Run Agent**, then click **Send (simulated)** on a critical supplier draft.
   - *Talking Point*: *"Supply chain teams spend hours reconciling spreadsheets across hubs. Here, the agent computes days-of-cover against supplier lead times across 25 SKUs, ranks critical stockouts, and writes consolidated Email and WhatsApp POs ready for one-click dispatch."*

3. **Claim Verification Agent (2:00 – 3:00)**
   - *Action*: Open **Claim Verification Agent**, select **Suspected Duplicate & Inflated Claim**, and click **Run Agent**.
   - *Talking Point*: *"Adjusters need speed without sacrificing governance. Notice the live audit trail: policy validity passes, but duplicate-ledger matching flags a prior claim at the exact same hospital—raising the fraud risk gauge and writing a plain-English SIU escalation brief."*

4. **Machine Lifecycle Agent (3:00 – 4:00)**
   - *Action*: Open **Machine Lifecycle Agent**, select **CMP-DEL-03 (Centrifugal Air Compressor 150HP)**, and click **Run Agent**.
   - *Talking Point*: *"Moving from reactive repairs to capital efficiency: the agent tracks rising vibration and thermal drift, estimates remaining useful life, models repair vs. replacement ROI, and schedules the next 90 days of maintenance to prevent ₹9.4L in unplanned downtime."*

5. **Customer Success Bot (4:00 – 5:00)**
   - *Action*: Open **Customer Success Bot**, pick the **At-Risk High-Value Renewal** persona, and hit **Send**.
   - *Talking Point*: *"Finally, revenue retention: the bot grounds its technical answer in internal docs while simultaneously recalculating sentiment and churn risk, opening a P1 escalation ticket, and recommending the exact executive recovery playbook to protect ₹42L in ARR."*
