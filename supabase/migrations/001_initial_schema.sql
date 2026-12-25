-- Aangan database schema (Postgres + Supabase Storage)
-- Run in Supabase SQL Editor or via `supabase db push`.

create extension if not exists "pgcrypto";

create table if not exists public.courtyards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  coordinator_token text not null,
  coordinator_token_hash text unique not null,
  is_demo boolean not null default false,
  demo_session_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_courtyards_demo_session
  on public.courtyards (demo_session_id)
  where demo_session_id is not null;

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  courtyard_id uuid not null references public.courtyards(id) on delete cascade,
  name text not null,
  relation text not null,
  language_code text not null,
  speaker_gender text not null default 'Female' check (speaker_gender in ('Female', 'Male')),
  role text not null default 'member' check (role in ('coordinator', 'member', 'elder')),
  phone text,
  access_token text not null,
  token_hash text unique not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_members_courtyard on public.members (courtyard_id);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  courtyard_id uuid not null references public.courtyards(id) on delete cascade,
  author_member_id uuid not null references public.members(id) on delete cascade,
  source_language text not null,
  raw_transcript text not null,
  original_audio_path text,
  duration_seconds double precision,
  input_mode text not null default 'voice' check (input_mode in ('voice', 'text', 'document')),
  stt_request_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_notes_courtyard_created
  on public.notes (courtyard_id, created_at desc);

create table if not exists public.note_renditions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  language_code text not null,
  translated_text text not null,
  tts_speaker text not null,
  tts_audio_path text,
  tts_content_type text not null default 'audio/mpeg',
  created_at timestamptz not null default now(),
  unique (note_id, language_code)
);

create index if not exists idx_renditions_note on public.note_renditions (note_id);

create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  courtyard_id uuid not null references public.courtyards(id) on delete cascade,
  note_id uuid references public.notes(id) on delete cascade,
  person_member_id uuid references public.members(id) on delete set null,
  person_name text not null,
  category text not null check (category in ('health', 'event', 'worry', 'request', 'good_news')),
  summary text not null,
  stated_date text,
  source_sentence text not null,
  status text not null default 'open' check (status in ('open', 'done')),
  prism_urgency_prob double precision,
  prism_score double precision,
  prism_scored_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create index if not exists idx_threads_courtyard_status
  on public.threads (courtyard_id, status, created_at desc);

create table if not exists public.call_briefs (
  id uuid primary key default gen_random_uuid(),
  courtyard_id uuid not null references public.courtyards(id) on delete cascade,
  target_member_id uuid not null references public.members(id) on delete cascade,
  viewer_language text not null,
  why text not null,
  things_to_ask jsonb not null default '[]'::jsonb,
  threads_fingerprint text not null,
  created_at timestamptz not null default now(),
  unique (courtyard_id, target_member_id, viewer_language)
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  courtyard_id uuid not null references public.courtyards(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  sarvam_job_id text not null,
  storage_path text,
  language_code text not null,
  status text not null default 'pending',
  extracted_json jsonb,
  readback_text text,
  readback_audio_path text,
  shared_thread_id uuid references public.threads(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_documents_courtyard on public.documents (courtyard_id, created_at desc);

create table if not exists public.call_recaps (
  id uuid primary key default gen_random_uuid(),
  courtyard_id uuid not null references public.courtyards(id) on delete cascade,
  member_id uuid references public.members(id) on delete set null,
  target_member_id uuid references public.members(id) on delete set null,
  raw_transcript text not null,
  clean_text text not null,
  corrections jsonb not null default '[]'::jsonb,
  applied_updates jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security with no anon/authenticated policies:
-- all access happens strictly via Next.js server routes using SUPABASE_SERVICE_ROLE_KEY
-- after validating unguessable courtyard/member tokens.
alter table public.courtyards enable row level security;
alter table public.members enable row level security;
alter table public.notes enable row level security;
alter table public.note_renditions enable row level security;
alter table public.threads enable row level security;
alter table public.call_briefs enable row level security;
alter table public.documents enable row level security;
alter table public.call_recaps enable row level security;

-- Create private storage bucket for voice notes, cached Bulbul TTS MP3s, and elder document photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'aangan-media',
  'aangan-media',
  false,
  10485760,
  array[
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/webm',
    'audio/mp4',
    'audio/x-m4a',
    'audio/ogg',
    'audio/aac',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf'
  ]
)
on conflict (id) do nothing;
