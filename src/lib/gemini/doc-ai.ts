import { Type } from "@google/genai";
import { z } from "zod";
import { generateGeminiWithFallback } from "@/lib/gemini/client";

export const DOCUMENT_SAFETY_DISCLAIMER =
  "Please confirm with a doctor or family.";

const DocExtractSchema = z.object({
  document_type: z.string().nullable().optional(),
  sender_or_doctor: z.string().nullable().optional(),
  stated_dates: z.array(z.string()).default([]),
  amounts_or_numbers: z.array(z.string()).default([]),
  key_facts: z.array(z.string()).default([]),
});

/**
 * Extract printed/handwritten text & dates from a scanned elder letter, bill, or prescription
 * using Gemini multimodal vision—never adding medical advice or unstated facts.
 */
export async function extractDocumentWithGemini(params: {
  buffer: Buffer;
  contentType: string;
}): Promise<{
  extracted: Record<string, unknown>;
  englishReadback: string;
}> {
  const { response } = await generateGeminiWithFallback({
    contents: [
      {
        text:
          "Read ONLY what is explicitly printed or handwritten on this paper/photo (prescription, bill, bank letter, lab report, or notice). " +
          "Do NOT interpret medical conditions, give medical advice, or guess missing details. Leave arrays empty or strings null if not clearly visible.",
      },
      {
        inlineData: {
          mimeType: params.contentType,
          data: params.buffer.toString("base64"),
        },
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          document_type: { type: Type.STRING, nullable: true },
          sender_or_doctor: { type: Type.STRING, nullable: true },
          stated_dates: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          amounts_or_numbers: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          key_facts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      },
    },
  });

  const rawText = response.text?.trim() ?? "{}";
  let extracted: Record<string, unknown> = {};
  try {
    const parsed = DocExtractSchema.safeParse(JSON.parse(rawText));
    if (parsed.success) {
      extracted = {
        document_type: parsed.data.document_type ?? null,
        sender_or_doctor: parsed.data.sender_or_doctor ?? null,
        stated_dates: parsed.data.stated_dates,
        amounts_or_numbers: parsed.data.amounts_or_numbers,
        key_facts: parsed.data.key_facts,
      };
    }
  } catch {
    extracted = {};
  }

  const parts: string[] = [];
  if (typeof extracted.document_type === "string" && extracted.document_type.trim()) {
    parts.push(`Document: ${extracted.document_type.trim()}.`);
  }
  if (
    typeof extracted.sender_or_doctor === "string" &&
    extracted.sender_or_doctor.trim()
  ) {
    parts.push(`From: ${extracted.sender_or_doctor.trim()}.`);
  }
  if (Array.isArray(extracted.stated_dates) && extracted.stated_dates.length > 0) {
    const dates = extracted.stated_dates.filter(
      (d): d is string => typeof d === "string" && d.trim().length > 0
    );
    if (dates.length > 0) parts.push(`Dates listed: ${dates.join(", ")}.`);
  }
  if (
    Array.isArray(extracted.amounts_or_numbers) &&
    extracted.amounts_or_numbers.length > 0
  ) {
    const nums = extracted.amounts_or_numbers.filter(
      (n): n is string => typeof n === "string" && n.trim().length > 0
    );
    if (nums.length > 0) parts.push(`Details listed: ${nums.join("; ")}.`);
  }
  if (Array.isArray(extracted.key_facts) && extracted.key_facts.length > 0) {
    const facts = extracted.key_facts.filter(
      (f): f is string => typeof f === "string" && f.trim().length > 0
    );
    if (facts.length > 0) {
      parts.push(`What it says: ${facts.slice(0, 5).join(". ")}.`);
    }
  }

  const englishReadback =
    parts.length > 0
      ? `${parts.join(" ")} ${DOCUMENT_SAFETY_DISCLAIMER}`
      : `Could not read clear printed text from this photo. ${DOCUMENT_SAFETY_DISCLAIMER}`;

  return { extracted, englishReadback };
}
