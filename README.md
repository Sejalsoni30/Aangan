# Aangan (आँगन) — A Voice Bridge That Gets Families Calling Each Other

Entry for the **Sarvam Year-End Hackathon** (*Call Family More* track).

> **Live App**: _Deploy on Vercel and add live URL here_  
> **Demo Video**: _Add 2-minute walkthrough video link here_  
> **Source Repo**: https://github.com/Sejalsoni30/Aangan

---

## The Problem

Multigenerational Indian families drift out of calling habit—not because they stop caring, but because elders prefer speaking in their mother tongue while younger relatives switch languages and miss the small day-to-day updates (*knee pain, a low medicine strip, Friday's clinic visit, a train booking*) that spark a real phone call.

**Aangan** bridges the courtyard across languages without requiring elders to learn menus or logins:

1. **Elders** get a high-contrast two-button link (`/e/[token]`): one huge **Record** button, one huge **Listen** button, spoken help, and a camera **Read paper / bill** helper.
2. **Family members** (`/m/[token]` & `/c/[token]`) hear every note translated and spoken in their own language, see **grounded life threads** extracted from voice notes, and get a **"Call Nani today"** card ranked by urgency—with *why* and *3 things to ask*, a tap-to-call `tel:` button, and one-tap **Done** / voice **Dictate recap** after the call.

---

## Architecture

```mermaid
flowchart TD
    Elder["Elder Screen (/e/token)<br/>2 huge buttons + Photo scan"] -->|WebM / MP4 <=30s| API["Next.js App Router API (/api/*)"]
    Member["Family Courtyard (/c/token, /m/token)<br/>Call Nani today + Threads + Dictate"] -->|Audio / Text / Photo| API
    API -->|AI Router (src/lib/ai/service.ts)| STT["Gemini Multimodal / Saaras v4<br/>Code-mixed STT + keyterms"]
    STT --> Translate["Gemini / Mayura &amp; Translate<br/>11 Indian languages + English"]
    Translate --> TTS["Gemini TTS (WAV) / Bulbul v4<br/>Per-(note, lang) audio cache"]
    STT --> Threads["Gemini JSON / Sarvam 105B<br/>Grounded threads + Call prep"]
    Threads --> Urgency["Gemini Scoring / Sarvam Prism<br/>Urgency probability ranking"]
    API -->|Photo scan| DocAI["Gemini Vision / Doc AI<br/>Printed text + Dates"]
    API -->|Post-call audio| Dictate["Gemini / Sarvam Dictate<br/>Clean recap + Thread updates"]
    API <--> DB["Firebase (Firestore + Storage)<br/>or Supabase (Postgres + Storage)"]
```

---

## AI Engine Stack & File Mapping

All AI requests run strictly **server-side** using `GEMINI_API_KEY` via the official `@google/genai` SDK (with optional Sarvam AI fallback if `SARVAM_API_KEY` is configured instead of Gemini, routed through [`src/lib/ai/service.ts`](src/lib/ai/service.ts)).

| Capability | Gemini Module (Primary, `GEMINI_API_KEY`) | Optional Sarvam Fallback (`SARVAM_API_KEY`) | Role in Aangan |
|---|---|---|---|
| **Speech-to-Text** | [`src/lib/gemini/stt.ts`](src/lib/gemini/stt.ts) (`gemini-3.6-flash` inline audio) | [`src/lib/sarvam/saaras.ts`](src/lib/sarvam/saaras.ts) (`saaras:v4`) | Transcribe <=30s family voice notes in code-mixed speech with family-name `keyterms` |
| **Translation** | [`src/lib/gemini/translate.ts`](src/lib/gemini/translate.ts) | [`src/lib/sarvam/translate.ts`](src/lib/sarvam/translate.ts) | Translate notes & readbacks across 11 Indian languages + English |
| **Text-to-Speech** | [`src/lib/gemini/tts.ts`](src/lib/gemini/tts.ts) (`gemini-3.8-flash-tts`, WAV normalized) | [`src/lib/sarvam/tts.ts`](src/lib/sarvam/tts.ts) (`bulbul:v4-flash`) | Synthesize cached spoken audio per `(note_id, language_code)` |
| **Threads & Call Prep** | [`src/lib/gemini/threads.ts`](src/lib/gemini/threads.ts) | [`src/lib/sarvam/threads.ts`](src/lib/sarvam/threads.ts) | Extract grounded threads (`health`, `event`, `worry`, `request`, `good_news`) + generate "3 things to ask" |
| **Urgency Ranking** | [`src/lib/gemini/urgency.ts`](src/lib/gemini/urgency.ts) | [`src/lib/sarvam/prism.ts`](src/lib/sarvam/prism.ts) | Score priority probability to rank who to call first |
| **Paper / Prescription Scan** | [`src/lib/gemini/doc-ai.ts`](src/lib/gemini/doc-ai.ts) | [`src/lib/sarvam/doc-ai.ts`](src/lib/sarvam/doc-ai.ts) | Extract printed text & dates + spoken disclaimer *"Please confirm with a doctor or family."* |
| **Post-Call Recap** | [`src/lib/gemini/dictate.ts`](src/lib/gemini/dictate.ts) | [`src/lib/sarvam/dictate.ts`](src/lib/sarvam/dictate.ts) | Turn post-call voice notes into clean recaps + structured thread closures/follow-ups |

---

## Languages

UI strings (`src/lib/i18n/strings.ts`), Saaras STT, Mayura / Sarvam-Translate, and Bulbul v4 Flash persona IDs (`src/lib/languages.ts`) cover 11 languages:

- **Hindi** (`hi-IN`), **English** (`en-IN`), **Bengali** (`bn-IN`), **Tamil** (`ta-IN`), **Telugu** (`te-IN`), **Marathi** (`mr-IN`), **Gujarati** (`gu-IN`), **Kannada** (`kn-IN`), **Malayalam** (`ml-IN`), **Punjabi** (`pa-IN`), **Odia** (`od-IN` on STT/TTS/Translate/DocAI, `or-IN` on Dictate & Bulbul speaker IDs).

Run the live end-to-end verification script (once `SARVAM_API_KEY` is configured in `.env.local`):

```bash
npm run test:languages
```

*(Only claim languages as live-tested after running `npm run test:languages` against your key and observing all 11 `[PASS]` rows.)*

---

## Setup & Deployment

### 1. Environment variables

Copy `.env.example` to `.env.local` (never commit `.env.local`). Aangan uses **Gemini (`GEMINI_API_KEY`)** by default (or `SARVAM_API_KEY` if preferred) with **Firebase (Cloud Firestore)** or **Supabase**:

```env
AI_PROVIDER=auto
GEMINI_API_KEY=your_gemini_api_key
DATABASE_PROVIDER=auto

# Option A: Firebase (Firestore + optional Storage bucket)
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@your-firebase-project-id.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
FIREBASE_STORAGE_BUCKET=your-firebase-project-id.firebasestorage.app

# Option B: Supabase (optional alternative)
# NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
# SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
# SUPABASE_STORAGE_BUCKET=aangan-media
```

### 2. Database & Private Storage

- **Firebase**: Create a Cloud Firestore database in your Firebase console, generate a Service Account private key JSON, and keep [`firestore.rules`](firestore.rules) / [`storage.rules`](storage.rules) locked down (`allow read, write: if false`). If `FIREBASE_STORAGE_BUCKET` is not set (e.g. Spark plan without Storage billing), voice notes and MP3 caches up to 700 KB automatically cache in Firestore `media_blobs`. Zero manual Firestore composite indexes are required.
- **Supabase (alternative)**: Run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) in the Supabase SQL Editor.

### 3. Pre-generate Demo Audio (optional, recommended before judging)

```bash
npm run seed:demo-audio
```

This generates static MP3 clips in `public/demo-audio/` for the synthetic **Kapoor Family Courtyard** so judges hear instant playback on "Try the demo family" (otherwise audio is synthesized via Bulbul v4 on first listen and cached in Supabase Storage).

### 4. Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### 5. Deploy on Vercel & Render

- **Vercel** ([`vercel.ts`](vercel.ts)):
  1. Push to GitHub and import the repository in Vercel.
  2. Add `GEMINI_API_KEY` (or `SARVAM_API_KEY`) and your Firebase env vars (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, optional `FIREBASE_STORAGE_BUCKET`) — or Supabase env vars — as **Secret** environment variables.
  3. Deploy (`vercel --prod` or Git integration).

- **Render** ([`render.yaml`](render.yaml)):
  1. In Render Dashboard, choose **New + -> Blueprint** and select `https://github.com/Sejalsoni30/Aangan`.
  2. Fill the prompted secret environment variables (`GEMINI_API_KEY` + Firebase or Supabase credentials).
  3. Render runs `npm ci && npm run build`, starts `npm run start` (listening on `$PORT`), and checks `/api/health`.

---

## Reliability & Safety

- **Unguessable token links**: Coordinator (`/c/[token]`), Member (`/m/[token]`), and Elder (`/e/[token]`) routes hash tokens with SHA-256; Supabase RLS blocks anonymous client queries.
- **Rate limiting**: Public routes (`/api/stt`, `/api/notes`, `/api/demo`, `/api/courtyards`, `/api/documents`, `/api/dictate`) enforce per-IP sliding-window limits.
- **Browser audio compatibility**: `MediaRecorder` negotiates `audio/webm;codecs=opus` -> `audio/webm` -> `audio/mp4` -> `audio/ogg` and normalizes MIME headers server-side.
- **Typed fallback & retries**: Plain-language errors with one-tap retry, plus a typed-text note input if microphone permission is denied.
- **Document AI safety**: Strictly reads printed text without medical diagnosis and displays/speaks *"Please confirm with a doctor or family."*
- **Deletion**: Individual notes and entire courtyards can be permanently deleted, removing both Postgres rows and private Storage objects.

---

## Known Limitations

- **30-second voice clip cap**: Saaras v4 synchronous REST (`POST /speech-to-text`) and Dictate clip (`POST /v2/dictate`) cap recordings at 30 seconds; the UI auto-stops cleanly at 29.5s. Longer audio would require the async Batch / Job APIs.
- **Document AI latency**: Sarvam Document AI runs asynchronously and polls every ~3.5 seconds, typically taking 5–20 seconds depending on image resolution.
- **SDK type lag on Dec 2026 voices**: `sarvamai@1.1.25` omits newer Dec 2026 v4 speaker literals from its TypeScript union (landing in `1.1.26`), so `src/lib/sarvam/tts.ts` casts validated OpenAPI speaker IDs cleanly.
- **Rate limiter scope**: The built-in sliding-window limiter is in-memory per serverless instance; for high-traffic production, swap `src/lib/rate-limit.ts` to Upstash Redis (`@upstash/ratelimit`).
