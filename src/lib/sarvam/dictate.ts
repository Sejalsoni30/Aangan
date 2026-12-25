import type { SarvamAI } from "sarvamai";
import { z } from "zod";
import { toDictateLanguageCode } from "@/lib/languages";
import { getSarvamClient } from "@/lib/sarvam/client";
import type { ThreadRow } from "@/lib/types";

const DictateStructuredSchema = z.object({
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
 * Call POST /v2/dictate (max 30s clip) to turn a post-call voice recap into
 * clean text + thread updates. Note: Dictate uses `or-IN` for Odia (`toDictateLanguageCode`).
 */
export async function dictatePostCallRecap(params: {
  buffer: Buffer;
  filename: string;
  contentType: string;
  languageCode: string;
  memberNames: string[];
  openThreads: Pick<ThreadRow, "id" | "person_name" | "summary" | "category">[];
}): Promise<DictateRecapResult> {
  const client = getSarvamClient();
  const dictateLang = toDictateLanguageCode(params.languageCode);

  const vocabulary = Array.from(new Set(params.memberNames))
    .filter((name) => name.trim().length > 0)
    .slice(0, 50)
    .map((word) => ({ word }));

  const threadContext =
    params.openThreads.length > 0
      ? params.openThreads
          .map((t) => `id=${t.id} | ${t.person_name} [${t.category}]: ${t.summary}`)
          .join("\n")
      : "No open threads.";

  const outputRules =
    `Given these open family threads:\n${threadContext}\n` +
    `Return ONLY valid JSON: {"close_thread_ids": string[] (IDs from the list above that the caller confirmed are resolved/discussed), ` +
    `"new_follow_up": {"summary": string, "category": "health"|"event"|"worry"|"request"|"good_news", "stated_date": string|null} | null}. ` +
    `Do not invent IDs or follow-ups that were not spoken.`;

  const response = await client.dictate.transcribe({
    file: {
      data: params.buffer,
      filename: params.filename,
      contentType: params.contentType,
    },
    language_code: dictateLang as SarvamAI.DictateLanguageCode,
    mode: "codemix",
    style: {
      preset: "clean",
    },
    ...(vocabulary.length > 0 ? { vocabulary } : {}),
    output_rules: outputRules,
  });

  let closeThreadIds: string[] = [];
  let newFollowUp: DictateRecapResult["newFollowUp"] = null;

  if (response.output?.text) {
    try {
      const jsonMatch = response.output.text.match(/\{[\s\S]*\}/);
      const raw = jsonMatch ? jsonMatch[0] : response.output.text;
      const parsed = DictateStructuredSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        const validIds = new Set(params.openThreads.map((t) => t.id));
        closeThreadIds = parsed.data.close_thread_ids.filter((id) =>
          validIds.has(id)
        );
        if (parsed.data.new_follow_up) {
          newFollowUp = {
            summary: parsed.data.new_follow_up.summary,
            category: parsed.data.new_follow_up.category,
            stated_date: parsed.data.new_follow_up.stated_date ?? null,
          };
        }
      }
    } catch {
      // Keep cleanText even if structured output couldn't parse
    }
  }

  return {
    transcript: response.transcript,
    cleanText: response.text,
    languageCode: response.language_code ?? null,
    degraded: response.degraded ?? null,
    corrections: (response.corrections ?? []).map((c) => ({
      heard: c.heard,
      wrote: c.wrote,
      source: c.source,
    })),
    closeThreadIds,
    newFollowUp,
  };
}
