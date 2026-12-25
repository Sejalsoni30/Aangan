import { z } from "zod";
import { getLanguageDisplayName } from "@/lib/languages";
import { getSarvamClient } from "@/lib/sarvam/client";
import type { MemberRow, ThreadCategory, ThreadRow } from "@/lib/types";

const ExtractedThreadSchema = z.object({
  person: z.string().min(1).max(80),
  category: z.enum(["health", "event", "worry", "request", "good_news"]),
  summary: z.string().min(3).max(240),
  stated_date: z.string().max(80).nullable().optional(),
  source_sentence: z.string().min(2).max(400),
});

const ToolThreadsPayloadSchema = z.object({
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

/**
 * Guardrail: verify the extracted `source_sentence` actually appears in (or substantially
 * overlaps with) the note transcript so Sarvam 105B cannot invent facts.
 */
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
 * Use Sarvam 105B (`sarvam-105b`, POST /v2/chat/completions) with tool calling
 * to extract grounded family threads from a transcript.
 */
export async function extractThreadsWithSarvam105B(params: {
  transcript: string;
  englishTranscript?: string;
  authorName: string;
  authorRelation: string;
  members: Pick<MemberRow, "name" | "relation">[];
}): Promise<ExtractedThreadDraft[]> {
  const cleanTranscript = params.transcript.trim();
  if (!cleanTranscript) return [];

  const client = getSarvamClient();
  const memberDirectory = params.members
    .map((m) => `${m.name} (${m.relation})`)
    .join(", ");

  const tools = [
    {
      type: "function" as const,
      function: {
        name: "record_family_threads",
        description:
          "Record concrete, actionable family updates mentioned in the voice note. Never invent facts or dates not stated.",
        parameters: {
          type: "object",
          properties: {
            threads: {
              type: "array",
              description: "List of extracted threads, or empty array if only a casual greeting.",
              items: {
                type: "object",
                properties: {
                  person: {
                    type: "string",
                    description:
                      "Name of the family member this update is about (default to the speaker if talking about themselves).",
                  },
                  category: {
                    type: "string",
                    enum: ["health", "event", "worry", "request", "good_news"],
                  },
                  summary: {
                    type: "string",
                    description: "Short, factual 1-sentence summary in plain English.",
                  },
                  stated_date: {
                    type: ["string", "null"],
                    description:
                      "Exact date or day ONLY if explicitly stated in the note (e.g. 'Sunday', '14 May', 'tomorrow'), otherwise null.",
                  },
                  source_sentence: {
                    type: "string",
                    description:
                      "Verbatim sentence or clause copied directly from the original transcript.",
                  },
                },
                required: [
                  "person",
                  "category",
                  "summary",
                  "stated_date",
                  "source_sentence",
                ],
                additionalProperties: false,
              },
            },
          },
          required: ["threads"],
          additionalProperties: false,
        },
      },
    },
  ];

  const userPrompt = [
    `Speaker: ${params.authorName} (${params.authorRelation})`,
    `Family members in courtyard: ${memberDirectory || params.authorName}`,
    `Original transcript: """${cleanTranscript}"""`,
    params.englishTranscript && params.englishTranscript !== cleanTranscript
      ? `English reference: """${params.englishTranscript}"""`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const response = await client.chat.completionsV2({
    model: "sarvam-105b",
    reasoning_effort: "low",
    max_tokens: 2048,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "You extract grounded family threads from short family voice notes so relatives know why to call each other. " +
          "Call record_family_threads with ONLY updates clearly present in the transcript. " +
          "Never invent dates, medical conditions, or requests. Copy source_sentence verbatim from Original transcript. " +
          "If the voice note is purely a brief hello with no concrete update, pass an empty threads array.",
      },
      { role: "user", content: userPrompt },
    ],
    tools,
    tool_choice: {
      type: "function",
      function: { name: "record_family_threads" },
    },
    parallel_tool_calls: false,
  });

  const message = response.choices?.[0]?.message;
  const toolCall = message?.tool_calls?.[0];
  const rawArgs = toolCall?.function?.arguments ?? message?.content;
  if (!rawArgs) return [];

  try {
    const parsedJson = JSON.parse(rawArgs);
    const validated = ToolThreadsPayloadSchema.safeParse(parsedJson);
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
 * Use Sarvam 105B (/v2/chat/completions) to craft the "Call Nani today" reason
 * and 3 grounded conversation prompts in the caller's language.
 */
export async function generateCallPrepBrief(params: {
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

  const client = getSarvamClient();
  const viewerLangLabel = getLanguageDisplayName(params.viewerLanguageCode);

  const threadLines = params.openThreads
    .slice(0, 6)
    .map(
      (t, idx) =>
        `${idx + 1}. [${t.category}] ${t.summary}${t.stated_date ? ` (stated date: ${t.stated_date})` : ""} — quote: "${t.source_sentence}"`
    )
    .join("\n");

  const response = await client.chat.completionsV2({
    model: "sarvam-105b",
    reasoning_effort: "low",
    max_tokens: 1536,
    temperature: 0.4,
    messages: [
      {
        role: "system",
        content:
          "You help family members actually pick up the phone and call each other. " +
          `Write the output in ${viewerLangLabel}. ` +
          "Base 'why' and 'things_to_ask' strictly on the listed open threads—never invent symptoms, appointments, or events not in the threads. " +
          "Keep 'why' to 1 short warm sentence and return exactly 3 short, natural questions in 'things_to_ask'.",
      },
      {
        role: "user",
        content: `Family member to call: ${params.targetMember.name} (${params.targetMember.relation})\nOpen threads:\n${threadLines}`,
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "call_prep_brief",
        strict: true,
        schema: {
          type: "object",
          properties: {
            why: { type: "string" },
            things_to_ask: {
              type: "array",
              items: { type: "string" },
              minItems: 3,
              maxItems: 3,
            },
          },
          required: ["why", "things_to_ask"],
          additionalProperties: false,
        },
      },
    },
  });

  const rawContent = response.choices?.[0]?.message?.content;
  if (rawContent) {
    try {
      const parsed = CallBriefSchema.safeParse(JSON.parse(rawContent));
      if (parsed.success) {
        return {
          why: parsed.data.why,
          thingsToAsk: parsed.data.things_to_ask,
        };
      }
    } catch {
      // Fallback below uses grounded summaries directly
    }
  }

  return {
    why: params.openThreads[0].summary,
    thingsToAsk: params.openThreads
      .slice(0, 3)
      .map((t) => `Ask about: ${t.summary}`),
  };
}
