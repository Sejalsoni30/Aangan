import { Type } from "@google/genai";
import { z } from "zod";
import { generateGeminiWithFallback } from "@/lib/gemini/client";

const UrgencySchema = z.object({
  urgency_prob: z.number().min(0).max(1),
  urgency_score: z.number().min(0).max(4),
});

export interface UrgencyResult {
  urgencyProb: number;
  urgencyScore: number;
}

/**
 * Score how urgent an open family thread is using Gemini structured JSON.
 */
export async function scoreThreadWithGemini(input: {
  person: string;
  category: string;
  summary: string;
  statedDate: string | null;
  sourceSentence: string;
}): Promise<UrgencyResult> {
  const prompt =
    "Score whether a family member should prioritize calling today based on this thread.\n" +
    "urgency_prob (0..1): high (0.75-0.95) for health issues, medication, worries, unpaid bills/deadlines, urgent requests, or tomorrow/today travel; medium (0.45-0.7) for timely this-week events; low (0.15-0.4) for casual good news.\n" +
    "urgency_score (0..4): 0=routine_catchup, 1=warm_check_in, 2=timely_this_week, 3=important_today, 4=urgent_now.\n" +
    `Person: ${input.person}\nCategory: ${input.category}\nSummary: ${input.summary}\n` +
    `Stated date: ${input.statedDate ?? "none"}\nSource quote: "${input.sourceSentence}"`;

  const { response } = await generateGeminiWithFallback({
    contents: [{ text: prompt }],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          urgency_prob: { type: Type.NUMBER },
          urgency_score: { type: Type.NUMBER },
        },
        required: ["urgency_prob", "urgency_score"],
      },
    },
  });

  const raw = response.text?.trim() ?? "";
  if (raw) {
    try {
      const parsed = UrgencySchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        return {
          urgencyProb: Number(parsed.data.urgency_prob.toFixed(4)),
          urgencyScore: Number(parsed.data.urgency_score.toFixed(3)),
        };
      }
    } catch {
      // Fallback heuristic below
    }
  }

  return { urgencyProb: 0.55, urgencyScore: 2.0 };
}
