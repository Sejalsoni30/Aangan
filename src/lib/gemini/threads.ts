import { Type } from "@google/genai";
import { z } from "zod";
import { generateGeminiWithFallback } from "@/lib/gemini/client";
import { getLanguageDisplayName } from "@/lib/languages";
import type { MemberRow, ThreadCategory, ThreadRow } from "@/lib/types";

const ExtractedThreadSchema = z.object({
  person: z.string().min(1).max(80),
  category: z.enum(["health", "event", "worry", "request", "good_news"]),
  summary: z.string().min(3).max(240),
  stated_date: z.string().max(80).nullable().optional(),
  source_sentence: z.string().min(2).max(400),
});

const ThreadsPayloadSchema = z.object({
  threads: z.array(ExtractedThreadSchema).max(6),
});

const CallBriefSchema = z.object({
  why: z.string().min(4).max(320),
  things_to_ask: z.array(z.string().min(3).max(180)).min(1).max(3),
});

export interface ExtractedThreadDraft {
  person: string;
  category: ThreadCategory;
  summary: string;
  stated_date: string | null;
  source_sentence: string;
}

function isGroundedInTranscript(sourceSentence: string, transcript: string): boolean {
  const normSource = sourceSentence
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const normTranscript = transcript
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normSource || !normTranscript) return false;
  if (normTranscript.includes(normSource)) return true;

  const sourceTokens = normSource.split(" ").filter((t) => t.length >= 2);
  if (sourceTokens.length === 0) return false;

  const transcriptSet = new Set(normTranscript.split(" "));
  const matched = sourceTokens.filter((t) => transcriptSet.has(t)).length;
  return matched / sourceTokens.length >= 0.55;
}

/**
 * Extract grounded family life threads using Gemini structured JSON output.
 */
export async function extractThreadsWithGemini(params: {
  transcript: string;
  englishTranscript?: string;
  authorName: string;
  authorRelation: string;
  members: Pick<MemberRow, "name" | "relation">[];
}): Promise<ExtractedThreadDraft[]> {
  const cleanTranscript = params.transcript.trim();
  if (!cleanTranscript) return [];

  const memberDirectory = params.members
    .map((m) => `${m.name} (${m.relation})`)
    .join(", ");

  const prompt = [
    "Extract concrete, actionable family updates from this voice note.",
    "Never invent symptoms, appointments, events, or dates not explicitly stated.",
    "For each thread, `source_sentence` MUST be copied verbatim from the original transcript.",
    "If it is only a casual greeting, return an empty threads array.",
    `Speaker: ${params.authorName} (${params.authorRelation})`,
    `Family members in courtyard: ${memberDirectory || params.authorName}`,
    `Original transcript: """${cleanTranscript}"""`,
    params.englishTranscript && params.englishTranscript !== cleanTranscript
      ? `English reference: """${params.englishTranscript}"""`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const { response } = await generateGeminiWithFallback({
    contents: [{ text: prompt }],
    config: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          threads: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                person: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ["health", "event", "worry", "request", "good_news"],
                },
                summary: { type: Type.STRING },
                stated_date: { type: Type.STRING, nullable: true },
                source_sentence: { type: Type.STRING },
              },
              required: ["person", "category", "summary", "source_sentence"],
            },
          },
        },
        required: ["threads"],
      },
    },
  });

  const rawText = response.text?.trim() ?? "";
  if (!rawText) return [];

  try {
    const validated = ThreadsPayloadSchema.safeParse(JSON.parse(rawText));
    if (!validated.success) return [];

    return validated.data.threads
      .filter((item) => isGroundedInTranscript(item.source_sentence, cleanTranscript))
      .map((item) => ({
        person: item.person.trim() || params.authorName,
        category: item.category,
        summary: item.summary.trim(),
        stated_date: item.stated_date?.trim() ? item.stated_date.trim() : null,
        source_sentence: item.source_sentence.trim(),
      }));
  } catch {
    return [];
  }
}

/**
 * Craft the "Call today" explanation and 3 grounded conversation prompts using Gemini.
 */
export async function generateCallPrepBriefWithGemini(params: {
  targetMember: Pick<MemberRow, "name" | "relation">;
  openThreads: Pick<
    ThreadRow,
    "category" | "summary" | "stated_date" | "source_sentence"
  >[];
  viewerLanguageCode: string;
}): Promise<{ why: string; thingsToAsk: string[] }> {
  if (params.openThreads.length === 0) {
    return {
      why: `Catch up warmly with ${params.targetMember.name}.`,
      thingsToAsk: [
        `How has your week been going, ${params.targetMember.name}?`,
        "Did anything interesting happen around the house lately?",
        "Is there anything you need help with this week?",
      ],
    };
  }

  const viewerLangLabel = getLanguageDisplayName(params.viewerLanguageCode);
  const threadLines = params.openThreads
    .slice(0, 6)
    .map(
      (t, idx) =>
        `${idx + 1}. [${t.category}] ${t.summary}${t.stated_date ? ` (stated date: ${t.stated_date})` : ""} — quote: "${t.source_sentence}"`
    )
    .join("\n");

  const { response } = await generateGeminiWithFallback({
    contents: [
      {
        text:
          `You help family members actually pick up the phone and call each other. Write the output in ${viewerLangLabel}.\n` +
          "Base 'why' and 'things_to_ask' strictly on the listed open threads—never invent facts.\n" +
          "Keep 'why' to 1 short warm sentence and return exactly 3 natural questions in 'things_to_ask'.\n\n" +
          `Family member to call: ${params.targetMember.name} (${params.targetMember.relation})\n` +
          `Open threads:\n${threadLines}`,
      },
    ],
    config: {
      temperature: 0.35,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          why: { type: Type.STRING },
          things_to_ask: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ["why", "things_to_ask"],
      },
    },
  });

  const rawText = response.text?.trim() ?? "";
  if (rawText) {
    try {
      const parsed = CallBriefSchema.safeParse(JSON.parse(rawText));
      if (parsed.success) {
        return {
          why: parsed.data.why,
          thingsToAsk: parsed.data.things_to_ask,
        };
      }
    } catch {
      // Fall through to grounded fallback
    }
  }

  return {
    why: params.openThreads[0].summary,
    thingsToAsk: params.openThreads
      .slice(0, 3)
      .map((t) => `Ask about: ${t.summary}`),
  };
}
