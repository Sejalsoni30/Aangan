import { SUPPORTED_LANGUAGE_CODES } from "@/lib/languages";
import { getSarvamClient } from "@/lib/sarvam/client";

const ELDER_DOC_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    document_type: {
      type: "string",
      description:
        "Kind of document printed on the page (e.g. prescription, electricity bill, bank letter, lab report, notice).",
    },
    sender_or_doctor: {
      type: "string",
      description:
        "Clinic, doctor, company, bank, or sender name explicitly printed on the page.",
    },
    stated_dates: {
      type: "array",
      description: "Important dates or due dates explicitly written on the page.",
      items: { type: "string" },
    },
    amounts_or_numbers: {
      type: "array",
      description:
        "Exact amounts due, medicine timings, or reference numbers explicitly printed.",
      items: { type: "string" },
    },
    key_facts: {
      type: "array",
      description:
        "Short factual points read directly from the page without adding medical advice or guesses.",
      items: { type: "string" },
    },
  },
};

export const DOCUMENT_SAFETY_DISCLAIMER =
  "Please confirm with a doctor or family.";

export async function submitDocumentExtractJob(params: {
  buffer: Buffer;
  filename: string;
  contentType: string;
  languageCode: string;
}): Promise<{ jobId: string; status: string }> {
  const client = getSarvamClient();
  const language = SUPPORTED_LANGUAGE_CODES.has(params.languageCode)
    ? params.languageCode
    : "hi-IN";

  const job = await client.docAi.extract({
    file: [
      {
        data: params.buffer,
        filename: params.filename,
        contentType: params.contentType,
      },
    ],
    schema: JSON.stringify(ELDER_DOC_EXTRACTION_SCHEMA),
    language,
    model: "sarvam-vision-v1",
    mode: "basic",
    output_format: "json",
    auto_orient: true,
    instructions:
      "Read only what is printed or handwritten on the page. Leave fields null if not visible. Do not interpret medical conditions or give medical advice.",
  });

  return {
    jobId: job.job_id,
    status: job.status,
  };
}

export async function checkDocumentJob(sarvamJobId: string): Promise<{
  status: string;
  extracted: Record<string, unknown> | null;
  englishReadback: string | null;
}> {
  const client = getSarvamClient();
  // Positional job_id per Sarvam JS SDK Document AI docs
  const st = await client.docAi.getStatus(sarvamJobId);

  if (!["completed", "partially_completed", "failed", "rejected"].includes(st.status)) {
    return { status: st.status, extracted: null, englishReadback: null };
  }

  if (st.status === "failed" || st.status === "rejected") {
    return { status: st.status, extracted: null, englishReadback: null };
  }

  const res = await client.docAi.getResults(sarvamJobId, { format: "json" });
  const extracted =
    "result" in res && res.result && typeof res.result === "object"
      ? (res.result as Record<string, unknown>)
      : {};

  const parts: string[] = [];
  if (typeof extracted.document_type === "string" && extracted.document_type.trim()) {
    parts.push(`Document: ${extracted.document_type.trim()}.`);
  }
  if (typeof extracted.sender_or_doctor === "string" && extracted.sender_or_doctor.trim()) {
    parts.push(`From: ${extracted.sender_or_doctor.trim()}.`);
  }
  if (Array.isArray(extracted.stated_dates) && extracted.stated_dates.length > 0) {
    const dates = extracted.stated_dates.filter((d): d is string => typeof d === "string" && d.trim().length > 0);
    if (dates.length > 0) {
      parts.push(`Dates listed: ${dates.join(", ")}.`);
    }
  }
  if (Array.isArray(extracted.amounts_or_numbers) && extracted.amounts_or_numbers.length > 0) {
    const nums = extracted.amounts_or_numbers.filter((n): n is string => typeof n === "string" && n.trim().length > 0);
    if (nums.length > 0) {
      parts.push(`Details listed: ${nums.join("; ")}.`);
    }
  }
  if (Array.isArray(extracted.key_facts) && extracted.key_facts.length > 0) {
    const facts = extracted.key_facts.filter((f): f is string => typeof f === "string" && f.trim().length > 0);
    if (facts.length > 0) {
      parts.push(`What it says: ${facts.slice(0, 5).join(". ")}.`);
    }
  }

  const readback =
    parts.length > 0
      ? `${parts.join(" ")} ${DOCUMENT_SAFETY_DISCLAIMER}`
      : `Could not read clear printed text from this photo. ${DOCUMENT_SAFETY_DISCLAIMER}`;

  return {
    status: st.status,
    extracted,
    englishReadback: readback,
  };
}
