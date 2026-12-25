import { getSarvamClient } from "@/lib/sarvam/client";

export interface PrismUrgencyResult {
  urgencyProb: number;
  urgencyScore: number;
}

/**
 * Score how urgent an open family thread is using Sarvam Prism (`sarvam-prism` on POST /v2/systemone).
 * Never sends temperature, max_tokens, stream, or images (refused with 422 on sarvam-prism).
 */
export async function scoreThreadWithPrism(input: {
  person: string;
  category: string;
  summary: string;
  statedDate: string | null;
  sourceSentence: string;
}): Promise<PrismUrgencyResult> {
  const client = getSarvamClient();

  const response = await client.decisions.create({
    model: "sarvam-prism",
    state: {
      person: input.person,
      category: input.category,
      summary: input.summary,
      stated_date: input.statedDate,
      source_sentence: input.sourceSentence,
    },
    questions: {
      needs_call_today: {
        type: "noul",
        instructions:
          "Should a family member prioritize calling this person today because of this update?",
        criteria: {
          true: "Health issue, medication/prescription, worry, unpaid bill or near deadline, urgent request, or time-sensitive travel/event.",
          false: "Casual check-in, general good news, or distant event with no time pressure today.",
        },
      },
      urgency_tier: {
        type: "score",
        instructions: "Rate how urgent it is to make a phone call today.",
        criteria: [
          "routine_catchup",
          "warm_check_in",
          "timely_this_week",
          "important_today",
          "urgent_now",
        ],
      },
    },
  });

  const noulAns = response.answers?.needs_call_today;
  const scoreAns = response.answers?.urgency_tier;

  const urgencyProb =
    noulAns && noulAns.type === "noul" ? Number(noulAns.noul.toFixed(4)) : 0.5;
  const urgencyScore =
    scoreAns && scoreAns.type === "score"
      ? Number(scoreAns.score.toFixed(3))
      : 2.0;

  return { urgencyProb, urgencyScore };
}
