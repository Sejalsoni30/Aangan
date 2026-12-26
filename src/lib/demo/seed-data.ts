import type { MemberRole, SpeakerGender, ThreadCategory } from "@/lib/types";

export interface DemoMemberSeed {
  key: string;
  name: string;
  relation: string;
  language_code: string;
  speaker_gender: SpeakerGender;
  role: MemberRole;
  phone: string;
}

export interface DemoNoteSeed {
  key: string;
  authorKey: string;
  source_language: string;
  raw_transcript: string;
  duration_seconds: number;
  hoursAgo: number;
  renditions: Record<string, string>;
  threads: Array<{
    personKey: string;
    category: ThreadCategory;
    summary: string;
    stated_date: string | null;
    source_sentence: string;
    prism_urgency_prob: number;
    prism_score: number;
  }>;
}

export const DEMO_COURTYARD_NAME = "Kapoor Family Courtyard (Demo)";

/**
 * 100% synthetic family fixtures for Judge Demo Mode (no real personal data).
 */
export const DEMO_MEMBERS: DemoMemberSeed[] = [
  {
    key: "nani",
    name: "Nani (Lata)",
    relation: "Grandmother",
    language_code: "hi-IN",
    speaker_gender: "Female",
    role: "elder",
    phone: "+910000000001",
  },
  {
    key: "rohan",
    name: "Rohan",
    relation: "Grandson",
    language_code: "en-IN",
    speaker_gender: "Male",
    role: "coordinator",
    phone: "+910000000002",
  },
  {
    key: "ananya",
    name: "Ananya",
    relation: "Daughter",
    language_code: "ta-IN",
    speaker_gender: "Female",
    role: "member",
    phone: "+910000000003",
  },
  {
    key: "meera",
    name: "Meera",
    relation: "Granddaughter",
    language_code: "mr-IN",
    speaker_gender: "Female",
    role: "member",
    phone: "+910000000004",
  },
];

export const DEMO_NOTES: DemoNoteSeed[] = [
  {
    key: "nani-health-bp",
    authorKey: "nani",
    source_language: "hi-IN",
    raw_transcript:
      "अरे बेटा, कल से घुटने में थोड़ा दर्द बढ़ गया है और BP की गोली भी खत्म होने वाली है। Friday को clinic जाना है, समय मिले तो phone करना।",
    duration_seconds: 12,
    hoursAgo: 3,
    renditions: {
      "hi-IN":
        "अरे बेटा, कल से घुटने में थोड़ा दर्द बढ़ गया है और BP की गोली भी खत्म होने वाली है। Friday को clinic जाना है, समय मिले तो phone करना।",
      "en-IN":
        "Dear, my knee pain has increased a bit since yesterday and my BP medicine is almost finished. I have to go to the clinic on Friday, call me when you get time.",
      "ta-IN":
        "மகனே, நேற்றிலிருந்து முழங்கால் வலி கொஞ்சம் அதிகமாகிவிட்டது, BP மாத்திரையும் தீர்ந்துபோகப் போகிறது. வெள்ளிக்கிழமை கிளினிக் போகணும், நேரம் கிடைத்தால் போன் பண்ணு.",
      "mr-IN":
        "बाळा, कालपासून गुडघेदुखी थोडी वाढली आहे आणि BP च्या गोळ्याही संपत आल्या आहेत. शुक्रवारी क्लिनिकला जायचे आहे, वेळ मिळाला तर फोन कर.",
    },
    threads: [
      {
        personKey: "nani",
        category: "health",
        summary: "Nani's knee pain worsened since yesterday and her BP medicine is running low.",
        stated_date: "Friday",
        source_sentence:
          "कल से घुटने में थोड़ा दर्द बढ़ गया है और BP की गोली भी खत्म होने वाली है। Friday को clinic जाना है, समय मिले तो phone करना।",
        prism_urgency_prob: 0.914,
        prism_score: 3.68,
      },
    ],
  },
  {
    key: "ananya-festival",
    authorKey: "ananya",
    source_language: "ta-IN",
    raw_transcript:
      "அம்மாவுக்காக Sunday காலை train ticket book பண்ணிட்டேன். வீட்டில் பூஜை சாமான் வாங்கணும், எல்லாரும் Saturday மாலை பேசலாமா?",
    duration_seconds: 10,
    hoursAgo: 8,
    renditions: {
      "ta-IN":
        "அம்மாவுக்காக Sunday காலை train ticket book பண்ணிட்டேன். வீட்டில் பூஜை சாமான் வாங்கணும், எல்லாரும் Saturday மாலை பேசலாமா?",
      "en-IN":
        "I booked the Sunday morning train ticket for Amma. We need to buy pooja items at home; can everyone talk on Saturday evening?",
      "hi-IN":
        "मैंने अम्मा के लिए Sunday सुबह का train ticket book कर दिया है। घर के लिए पूजा का सामान लेना है, क्या सब Saturday शाम को बात कर सकते हैं?",
      "mr-IN":
        "मी आईसाठी रविवार सकाळचे ट्रेन तिकीट बुक केले आहे. घरात पूजेचे सामान घ्यायचे आहे, सगळे शनिवारी संध्याकाळी बोलूया का?",
    },
    threads: [
      {
        personKey: "ananya",
        category: "event",
        summary: "Ananya booked Amma's Sunday morning train ticket and wants a family call Saturday evening.",
        stated_date: "Saturday evening / Sunday morning",
        source_sentence:
          "அம்மாவுக்காக Sunday காலை train ticket book பண்ணிட்டேன். வீட்டில் பூஜை சாமான் வாங்கணும், எல்லாரும் Saturday மாலை பேசலாமா?",
        prism_urgency_prob: 0.642,
        prism_score: 2.41,
      },
    ],
  },
  {
    key: "meera-good-news",
    authorKey: "meera",
    source_language: "mr-IN",
    raw_transcript:
      "आजी, आमच्या बागेत आज पहिला मोगरा फुलला आणि माझा project presentation खूप छान झाला! Weekend ला घरी येतेय.",
    duration_seconds: 8,
    hoursAgo: 18,
    renditions: {
      "mr-IN":
        "आजी, आमच्या बागेत आज पहिला मोगरा फुलला आणि माझा project presentation खूप छान झाला! Weekend ला घरी येतेय.",
      "en-IN":
        "Aaji, the first jasmine bloomed in our garden today and my project presentation went really well! I am coming home this weekend.",
      "hi-IN":
        "नानी, आज हमारे बगीचे में पहला मोगरा खिला और मेरा project presentation बहुत अच्छा रहा! Weekend पर घर आ रही हूँ।",
      "ta-IN":
        "பாட்டி, இன்று எங்கள் தோட்டத்தில் முதல் மல்லிகை பூத்தது, என் project presentation-உம் ரொம்ப நல்லா போச்சு! இந்த weekend வீட்டுக்கு வரேன்.",
    },
    threads: [
      {
        personKey: "meera",
        category: "good_news",
        summary: "Meera's project presentation went great and she is visiting home this weekend.",
        stated_date: "This weekend",
        source_sentence:
          "माझा project presentation खूप छान झाला! Weekend ला घरी येतेय.",
        prism_urgency_prob: 0.285,
        prism_score: 1.15,
      },
    ],
  },
];

export const DEMO_CALL_BRIEFS: Record<
  string,
  Record<string, { why: string; things_to_ask: string[] }>
> = {
  nani: {
    "en-IN": {
      why: "Nani mentioned worsening knee pain, running low on BP medicine, and a clinic visit on Friday.",
      things_to_ask: [
        "How is your knee feeling today, and are you able to walk comfortably around the house?",
        "How many days of your BP medicine are left—should Rohan or Ananya order a refill before Friday?",
        "What time is Friday's clinic visit and is someone coming along with you?",
      ],
    },
    "hi-IN": {
      why: "नानी ने बताया कि घुटने का दर्द बढ़ा है, BP की गोली खत्म होने वाली है और Friday को clinic जाना है।",
      things_to_ask: [
        "आज घुटने का दर्द कैसा है, क्या घर में चलने-फिरने में आराम है?",
        "BP की कितनी गोलियाँ बची हैं—क्या Friday से पहले दवाई मंगवा दें?",
        "Friday को clinic कितने बजे जाना है और साथ कौन जा रहा है?",
      ],
    },
  },
  ananya: {
    "en-IN": {
      why: "Ananya booked Amma's Sunday morning train ticket and asked for a Saturday evening family check-in.",
      things_to_ask: [
        "What train and coach is Amma's Sunday morning ticket booked on?",
        "Which pooja items still need to be picked up before Sunday?",
        "What time on Saturday evening works best for everyone to call together?",
      ],
    },
  },
  meera: {
    "en-IN": {
      why: "Meera shared good news about her project presentation and plans to visit home this weekend.",
      things_to_ask: [
        "Congratulations! How did the team react to your project presentation?",
        "What day and time are you reaching home this weekend?",
        "Do you want Nani to make anything special when you arrive?",
      ],
    },
  },
};

export const DEMO_DOCUMENT = {
  memberKey: "nani",
  language_code: "en-IN",
  extracted_json: {
    document_type: "OPD Prescription",
    sender_or_doctor: "Dr. Mehta · City Care Clinic",
    stated_dates: ["3 days medicine left", "Re-visit in 5 days"],
    amounts_or_numbers: ["Tab Telma 40 mg (1-0-0 morning)", "Tab Ecosprin 75 mg (night)"],
    key_facts: [
      "Blood pressure tablets (Telma 40 mg) finish in 3 days",
      "Clinic follow-up visit in 5 days",
    ],
  },
  readback_text:
    "Prescription from Dr. Mehta: Blood pressure tablets (Telma 40 mg morning) finish in 3 days; clinic follow-up visit in 5 days. Please confirm with a doctor or family.",
  readback_audio_path: "demo-doc:prescription",
};
