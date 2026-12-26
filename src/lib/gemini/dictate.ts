import { Type } from "@google/genai";
import { z } from "zod";
import { generateGeminiWithFallback } from "@/lib/gemini/client";
import { getLanguageDisplayName } from "@/lib/languages";
import type { ThreadRow } from "@/lib/types";

const GeminiDictateSchema = z.object({
  raw_transcript: z.string(),
  clean_text: z.string(),
  detected_language_code: z.string().nullable().optional(),
  close_thread_ids: z.array(z.string()).default([]),
  new_follow_up: z
    .object({
      summary: z.string().min(3),
      category: z.enum(["health", "event", "worry", "request", "good_news"]),
      stated_date: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export interface DictateRecapResult {
  transcript: string;
  cleanText: string;
  languageCode: string | null;
  degraded: string | null;
  corrections: Array<{ heard: string; wrote: string; source: string }>;
  closeThreadIds: string[];
  newFollowUp: {
    summary: string;
    category: "health" | "event" | "worry" | "request" | "good_news";
    stated_date: string | null;
  } | null;
}

/**
 * Turn a post-call spoken recap clip into clean text + thread updates using Gemini multimodal audio.
 */
export async function dictatePostCallWithGemini(params: {
  buffer: Buffer;
  filename: string;
  contentType: string;
  languageCode: string;
  memberNames: string[];
  openThreads: Pick<ThreadRow, "id" | "person_name" | "summary" | "category">[];
}): Promise<DictateRecapResult> {
  const threadContext =
    params.openThreads.length > 0
      ? params.openThreads
          .map((t) => `id=${t.id} | ${t.person_name} [${t.category}]: ${t.summary}`)
          .join("\n")
      : "No open threads.";

  const namesList = Array.from(new Set(params.memberNames))
    .filter((n) => n.trim().length > 0)
    .slice(0, 50)
    .join(", ");

  const prompt = [
    `Listen to this post-call family recap (expected language: ${getLanguageDisplayName(params.languageCode)}).`,
    namesList ? `Family member names for accurate spelling: ${namesList}.` : null,
    "1. Provide `raw_transcript` (what was spoken) and `clean_text` (a crisp, polite 1-2 sentence post-call summary).",
    `2. Given these open family threads:\n${threadContext}`,
    "Set `close_thread_ids` ONLY to exact thread IDs from the list above that the speaker confirmed were discussed/resolved.",
    "If the speaker mentions a new follow-up action/date for next time, set `new_follow_up`, otherwise null. Never invent follow-ups not spoken.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const { response } = await generateGeminiWithFallback({
    contents: [
      { text: prompt },
      {
        inlineData: {
          mimeType: params.contentType,
          data: params.buffer.toString("base64"),
        },
      },
    ],
    config: {
      temperature: 0.15,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          raw_transcript: { type: Type.STRING },
          clean_text: { type: Type.STRING },
          detected_language_code: { type: Type.STRING, nullable: true },
          close_thread_ids: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          new_follow_up: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              summary: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: ["health", "event", "worry", "request", "good_news"],
              },
              stated_date: { type: Type.STRING, nullable: true },
            },
            required: ["summary", "category"],
          },
        },
        required: ["raw_transcript", "clean_text", "close_thread_ids"],
      },
    },
  });

  const rawJson = response.text?.trim() ?? "";
  let transcript = "";
  let cleanText = "";
  let languageCode: string | null = params.languageCode;
  let closeThreadIds: string[] = [];
  let newFollowUp: DictateRecapResult["newFollowUp"] = null;

  if (rawJson) {
    try {
      const parsed = GeminiDictateSchema.safeParse(JSON.parse(rawJson));
      if (parsed.success) {
        transcript = parsed.data.raw_transcript.trim();
        cleanText = parsed.data.clean_text.trim() || transcript;
        languageCode = parsed.data.detected_language_code ?? params.languageCode;
        const validIds = new Set(params.openThreads.map((t) => t.id));
        closeThreadIds = parsed.data.close_thread_ids.filter((id) =>
          validIds.has(id)
        );
        if (parsed.data.new_follow_up) {
          newFollowUp = {
            summary: parsed.data.new_follow_up.summary.trim(),
            category: parsed.data.new_follow_up.category,
            stated_date: parsed.data.new_follow_up.stated_date?.trim() ?? null,
          };
        }
      }
    } catch {
      cleanText = rawJson;
      transcript = rawJson;
    }
  }

  return {
    transcript,
    cleanText,
    languageCode,
    degraded: null,
    corrections: [],
    closeThreadIds,
    newFollowUp,
  };
}
