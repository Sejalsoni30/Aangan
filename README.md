# Aangan (आँगन)

**Hear your family. Know when to call.**

Aangan is a calm, multilingual voice bridge built across **11 Indian languages** so elders can share daily updates without menus or logins, and family members hear every note in their own language with one clear call priority.

---

## How the Website Works

1. **Interactive Landing Page (`/`)**
   - **Live Multilingual Preview**: Listen to Nani's Hindi voice note in the original Hindi or translated across Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, and English.
   - **Before → After Paper Scan**: Tap a blurry prescription or electricity bill sample to see how photos turn into plain-language summaries read aloud.
   - **Urgent Escalation Preview (`>90%`)**: Toggle between calm daily notes (`32%`) and urgent alerts (`94%`) with a WhatsApp family fallback preview.
   - **Instant Setup & Judge Demo**: Click **Try the demo family** for a pre-seeded isolated courtyard, or create your own family courtyard and click **Preview Elder View** right away.
2. **Elder Screen (`/e/[token]`)**
   - Two large, high-contrast buttons—**Tap to speak** and **Listen to family**—plus one-tap paper/bill readback and zero menus.
3. **Coordinator & Family Courtyard (`/c/[token]`, `/m/[token]`)**
   - Ranked **"Call today"** card showing *why*, *3 things to ask*, a tap-to-call button, translated voice notes, document scanning, and a 10-second post-call voice recap that updates open topics.

---

## Tech Stack

- **App**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 (PWA)
- **AI (`GEMINI_API_KEY`, server-side only)**: Google Gemini (`@google/genai`) for speech-to-text, translation, text-to-speech, document reading, priority ranking, and post-call recaps
- **Database & Storage**: Firebase (Cloud Firestore + Storage) or Supabase (Postgres + Storage), with private SHA-256 hashed link tokens

---

## Run Locally

```bash
npm install
cp .env.example .env.local
# Add GEMINI_API_KEY and Firebase (or Supabase) credentials to .env.local
npm run dev
```

Open `http://localhost:3000`.

## Deploy

- **Vercel**: Import the repo (configured via [`vercel.ts`](vercel.ts)) and add env vars from [`.env.example`](.env.example).
- **Render**: Create a Blueprint from [`render.yaml`](render.yaml) and add the same secret env vars.
