export type SpeakerGender = "Female" | "Male";
export type MemberRole = "coordinator" | "member" | "elder";
export type ThreadCategory = "health" | "event" | "worry" | "request" | "good_news";
export type ThreadStatus = "open" | "done";

export interface CourtyardRow {
  id: string;
  name: string;
  coordinator_token: string;
  is_demo: boolean;
  demo_session_id: string | null;
  created_at: string;
}

export interface MemberRow {
  id: string;
  courtyard_id: string;
  name: string;
  relation: string;
  language_code: string;
  speaker_gender: SpeakerGender;
  role: MemberRole;
  phone: string | null;
  access_token?: string;
  created_at: string;
}

export interface NoteRow {
  id: string;
  courtyard_id: string;
  author_member_id: string;
  source_language: string;
  raw_transcript: string;
  duration_seconds: number | null;
  original_audio_path: string | null;
  input_mode: "voice" | "text" | "document";
  stt_request_id: string | null;
  created_at: string;
}

export interface NoteRenditionRow {
  id: string;
  note_id: string;
  language_code: string;
  translated_text: string;
  tts_speaker: string;
  tts_audio_path: string | null;
  tts_content_type: string;
  created_at: string;
}

export interface NoteWithAuthor {
  id: string;
  courtyard_id: string;
  author_member_id: string;
  author_name: string;
  author_relation: string;
  source_language: string;
  raw_transcript: string;
  input_mode: "voice" | "text" | "document";
  duration_seconds: number | null;
  created_at: string;
  rendition: NoteRenditionRow | null;
}

export interface ThreadRow {
  id: string;
  courtyard_id: string;
  note_id: string | null;
  person_member_id: string | null;
  person_name: string;
  category: ThreadCategory;
  summary: string;
  stated_date: string | null;
  source_sentence: string;
  status: ThreadStatus;
  prism_urgency_prob: number | null;
  prism_score: number | null;
  prism_scored_at: string | null;
  resolution_note: string | null;
  created_at: string;
  closed_at: string | null;
}

export interface CallPriorityCard {
  member: MemberRow;
  urgencyProb: number;
  urgencyScore: number;
  why: string;
  thingsToAsk: string[];
  openThreads: ThreadRow[];
}

export interface DocumentRow {
  id: string;
  courtyard_id: string;
  member_id: string;
  sarvam_job_id: string;
  storage_path: string | null;
  language_code: string;
  status: string;
  extracted_json: Record<string, unknown> | null;
  readback_text: string | null;
  readback_audio_path: string | null;
  shared_thread_id: string | null;
  created_at: string;
}

export interface CallRecapRow {
  id: string;
  courtyard_id: string;
  member_id: string | null;
  target_member_id: string | null;
  author_name: string;
  target_member_name: string | null;
  clean_text: string;
  corrections: Array<{ original?: string; corrected?: string }>;
  applied_updates: {
    closed_thread_ids?: string[];
    created_thread_id?: string | null;
  };
  created_at: string;
}

export interface CourtyardSnapshot {
  courtyard: {
    id: string;
    name: string;
    is_demo: boolean;
    created_at: string;
    coordinator_token?: string;
  };
  viewer: MemberRow;
  viewerKind: "coordinator" | "member" | "elder";
  members: MemberRow[];
  notes: NoteWithAuthor[];
  threads: ThreadRow[];
  callQueue: CallPriorityCard[];
  documents: DocumentRow[];
  recaps: CallRecapRow[];
}
