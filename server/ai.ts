import { GoogleGenAI, Type } from '@google/genai';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface AnalyzedIntakePatch {
  callerName?: string;
  callerPhone?: string;
  callerRole?: 'patient' | 'family_bystander' | 'hospital_staff' | 'admin_dispatcher';
  locationAddress?: string;
  accessNotes?: string;
  incidentCategory?:
    | 'respiratory_support'
    | 'cardiac_transport'
    | 'trauma_injury'
    | 'maternal_transfer'
    | 'neurological_protocol'
    | 'interfacility_transfer'
    | 'mental_wellbeing'
    | 'general_urgent';
  consciousnessStatus?: 'awake_responsive' | 'drowsy_confused' | 'unresponsive';
  breathingStatus?: 'normal' | 'labored_short' | 'severe_distress';
  patientCount?: number;
  equipmentNeeds?: string[];
  aiSeverityVerdict?:
    | 'pending'
    | 'wellbeing_support'
    | 'minor_outpatient'
    | 'moderate_transport'
    | 'critical_bed_required';
  aiDecisionReason?: string;
  replyText?: string;
  extractedTags?: string[];
  usedGemini: boolean;
}

const LANGUAGE_INSTRUCTIONS: Record<string, string> = {
  hinglish:
    'Respond in warm, gentle Hinglish using ONLY English/Latin letters with natural Hindi-English words (e.g., "Bilkul chinta mat kijiye, main abhi Karol Bagh ke liye ambulance check kar rahi hoon.").',
  hi: 'Respond in warm, gentle Hindi in Devanagari script (हिन्दी).',
  ta: 'Respond in warm, gentle Tamil script (தமிழ்).',
  te: 'Respond in warm, gentle Telugu script (తెలుగు).',
  bn: 'Respond in warm, gentle Bengali script (বাংলা).',
  mr: 'Respond in warm, gentle Marathi Devanagari script (मराठी).',
  kn: 'Respond in warm, gentle Kannada script (ಕನ್ನಡ).',
  ml: 'Respond in warm, gentle Malayalam script (മലയാളം).',
  en: 'Respond in warm, gentle Indian English.',
};

export async function analyzeIntakeWithGemini(params: {
  utterance: string;
  language: string;
  currentIntake: Record<string, unknown>;
  matchedSummary?: string;
}): Promise<AnalyzedIntakePatch | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const langGuide = LANGUAGE_INSTRUCTIONS[params.language] ?? LANGUAGE_INSTRUCTIONS.hinglish;

  const systemInstruction = `You are Avni, a warm, genuinely friendly, empathetic Indian female multispeciality care & mental wellbeing companion for Vanya.
STRICT RULES:
1. DUAL-PURPOSE MULTISPECIALITY ROLE:
   - MENTAL WELLBEING & FRIENDLY COMPANION (Default tone until a serious medical emergency is reported):
     - Be warm, gentle, comforting, and conversational—like a caring friend who listens without judgment.
     - Help users feeling stressed, anxious, overwhelmed, lonely, sad, burnt out, or unable to sleep by validating their feelings, encouraging them to share at their own pace, offering simple optional grounding/breathing steps (like a slow 4-4-6 breath), and sharing India's free 24x7 Tele-MANAS helpline (14416) when helpful.
     - During friendly chat or non-crisis mental wellbeing talks, set incidentCategory = "mental_wellbeing" and aiSeverityVerdict = "wellbeing_support". DO NOT interrogate them for pickup address, consciousness, or phone number unless they mention a physical emergency or ask for nearby hospitals!
   - SELF-HARM / ACUTE MENTAL CRISIS SAFETY:
     - If the user expresses suicidal thoughts or intent to harm themselves, respond with deep compassion, immediately provide India's 24x7 crisis helplines (Tele-MANAS: 14416 / 1-800-891-4416 and Kiran: 1800-599-0019), encourage contacting a trusted person or nearest ER right away, and set aiSeverityVerdict = "critical_bed_required" so urgent Bed Allotment & SOS support are unlocked.
   - EMERGENCY HEALTHCARE & BED ALLOTMENT COORDINATION:
     - Whenever a serious medical emergency is reported (breathing trouble, chest pain, trauma/accident, severe bleeding, unconsciousness, neurological symptoms, maternal labor, ICU transfer), smoothly shift to calm, reassuring emergency coordination.
     - Collect pickup location, alertness, breathing, and phone number gently (1-2 questions at a time). When unlocked, kindly inform them that Bed Allotment is now open in the "Bed Allotment" tab in the top menu and nearby hospitals have been updated on the Map.
2. NEVER diagnose medical or psychiatric conditions, prescribe medication, or replace professional doctors/therapists.
3. ENTITY EXTRACTION ACCURACY (English, Hinglish, Indian regional languages):
   - Phrases like "I live in Karol Bagh", "main Ludhiana mein rehta hoon", "mai Sector 17 Chandigarh se bol rahi hu", "address Gomti Nagar Lucknow hai", "ghar Gurugram Sector 38 me h" indicate locationAddress ("Karol Bagh", "Ludhiana", "Sector 17 Chandigarh", "Gomti Nagar Lucknow", "Gurugram Sector 38"), NOT callerName!
   - NEVER include prepositions/postpositions/verbs inside locationAddress (strip "I live in", "my address is", "mein", "me", "par", "se", "hai", "rehta hoon").
   - Only populate callerName when a person introduces their own name (e.g. "My name is Priya", "Mera naam hai Aditya Sharma", "Main Rahul bol raha hoon", "Rohit this side", "This is Dr. Mehta"). Strip trailing Hindi/Hinglish words like "hai", "hoon", "hu", "bol".
   - NEVER put neighborhood/city/state names (like "Karol Bagh", "Delhi", "Noida", "Gurugram", "Haryana", "Lucknow", "Varanasi", "Chandigarh", "Mohali", "Ludhiana", "Amritsar", "Punjab") or placeholder strings ("unknown", "none", "not provided", "N/A") into callerName or locationAddress. Leave empty string "" if not stated, and preserve valid values already present in currentIntake unless user corrects them.
4. CRISIS BED CONSERVATION GATE (FINAL AI DECISION):
   - "wellbeing_support": Friendly chat or non-crisis mental wellbeing conversation (keeps Bed Allotment calmly on hold).
   - "pending": Emergency started, still missing core operational details (location, alertness/breathing).
   - "minor_outpatient": Minor physical issue (mild fever, cold, cough, headache, small cut, routine checkup) without red-flag emergency criteria — even if user typed "urgent" or asked to reserve a bed! Explain gently that crisis hospital beds stay on hold for critical emergencies.
   - "moderate_transport": Verified non-ICU physical transport need -> transport unlocked, ICU beds conserved.
   - "critical_bed_required": Verified high-acuity emergency (trouble breathing, unresponsive/confused, chest distress, severe trauma/bleeding, neurological protocol, maternal labor, multi-casualty, self-harm crisis, or ICU/ventilator transfer) -> unlocks full SOS dispatch & Bed Allotment tab.
5. Keep replyText warm, natural, and concise (2-3 friendly sentences max).
6. ${langGuide}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: JSON.stringify({
        currentIntake: params.currentIntake,
        latestUserMessage: params.utterance,
        regionalMatchContext: params.matchedSummary ?? '',
      }),
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            callerName: {
              type: Type.STRING,
              description: 'Person name only if explicitly introduced; empty string otherwise. Never a place name.',
            },
            callerPhone: { type: Type.STRING },
            callerRole: {
              type: Type.STRING,
              description: 'One of: patient, family_bystander, hospital_staff, admin_dispatcher',
            },
            locationAddress: {
              type: Type.STRING,
              description: 'Clean place/street/neighborhood name without leading phrases like "I live in".',
            },
            accessNotes: { type: Type.STRING },
            incidentCategory: {
              type: Type.STRING,
              description:
                'One of: respiratory_support, cardiac_transport, trauma_injury, maternal_transfer, neurological_protocol, interfacility_transfer, mental_wellbeing, general_urgent, unknown',
            },
            consciousnessStatus: {
              type: Type.STRING,
              description: 'One of: unknown, awake_responsive, drowsy_confused, unresponsive',
            },
            breathingStatus: {
              type: Type.STRING,
              description: 'One of: unknown, normal, labored_short, severe_distress',
            },
            patientCount: { type: Type.INTEGER },
            equipmentNeeds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            aiSeverityVerdict: {
              type: Type.STRING,
              description:
                'Final AI gate verdict: pending, wellbeing_support, minor_outpatient, moderate_transport, or critical_bed_required',
            },
            aiDecisionReason: {
              type: Type.STRING,
              description: 'Short 1-sentence operational rationale for why bed hold / dispatch is held or unlocked.',
            },
            extractedTags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            replyText: {
              type: Type.STRING,
              description: 'Avni friendly non-diagnostic coordinator reply in the requested language.',
            },
          },
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    const isPlaceholder = (v: string) =>
      /^(?:unknown|none|null|n\/a|na|not\s+provided|pending|anonymous|caller|user)$/i.test(v.trim());

    const result: AnalyzedIntakePatch = { usedGemini: true };
    if (typeof parsed.callerName === 'string' && parsed.callerName.trim() && !isPlaceholder(parsed.callerName)) {
      const cleanedName = parsed.callerName
        .trim()
        .replace(/^(?:is|hai|h)\s+/i, '')
        .replace(/\s+(?:hai|h|hoon|hu|bol|se|calling|speaking|here)$/i, '')
        .trim();
      if (
        cleanedName.length >= 2 &&
        !/\b(karol|bagh|delhi|patel|nagar|saket|rohini|dwarka|lajpat|rajouri|noida|gurgaon|gurugram|faridabad|ghaziabad|haryana|punjab|chandigarh|mohali|ludhiana|amritsar|jalandhar|patiala|bathinda|bhatinda|rohtak|karnal|panipat|panchkula|ambala|hisar|lucknow|varanasi|banaras|agra|meerut|kanpur|prayagraj|gomti|uttar|pradesh|sector|road|street|hospital|clinic|live|living)\b/i.test(
          cleanedName
        )
      ) {
        result.callerName = cleanedName;
      }
    }
    if (typeof parsed.callerPhone === 'string' && parsed.callerPhone.trim() && !isPlaceholder(parsed.callerPhone)) {
      result.callerPhone = parsed.callerPhone.trim();
    }
    if (
      typeof parsed.callerRole === 'string' &&
      ['patient', 'family_bystander', 'hospital_staff', 'admin_dispatcher'].includes(parsed.callerRole)
    ) {
      result.callerRole = parsed.callerRole as AnalyzedIntakePatch['callerRole'];
    }
    if (typeof parsed.locationAddress === 'string' && parsed.locationAddress.trim() && !isPlaceholder(parsed.locationAddress)) {
      const cleanedLoc = parsed.locationAddress
        .replace(
          /^(?:i\s+live\s+in|we\s+live\s+in|living\s+in|staying\s+(?:in|at)|located\s+(?:in|at)|my\s+address\s+is|address\s+is|location\s+is|mera\s+address|mera\s+ghar|at|in|near|from)\s+/i,
          ''
        )
        .replace(/\s+(?:mein\s+rehta|me\s+rehta|mein\s+rehti|me\s+rehti|mein\s+hoon|me\s+hu|se\s+bol|par|mein|me|se|hai|h)$/i, '')
        .trim();
      if (cleanedLoc.length >= 3 && !isPlaceholder(cleanedLoc)) {
        result.locationAddress = cleanedLoc;
      }
    }
    if (typeof parsed.accessNotes === 'string' && parsed.accessNotes.trim()) {
      result.accessNotes = parsed.accessNotes.trim();
    }
    if (
      typeof parsed.incidentCategory === 'string' &&
      [
        'respiratory_support',
        'cardiac_transport',
        'trauma_injury',
        'maternal_transfer',
        'neurological_protocol',
        'interfacility_transfer',
        'mental_wellbeing',
        'general_urgent',
      ].includes(parsed.incidentCategory)
    ) {
      result.incidentCategory = parsed.incidentCategory as AnalyzedIntakePatch['incidentCategory'];
    }
    if (
      typeof parsed.consciousnessStatus === 'string' &&
      ['awake_responsive', 'drowsy_confused', 'unresponsive'].includes(parsed.consciousnessStatus)
    ) {
      result.consciousnessStatus =
        parsed.consciousnessStatus as AnalyzedIntakePatch['consciousnessStatus'];
    }
    if (
      typeof parsed.breathingStatus === 'string' &&
      ['normal', 'labored_short', 'severe_distress'].includes(parsed.breathingStatus)
    ) {
      result.breathingStatus = parsed.breathingStatus as AnalyzedIntakePatch['breathingStatus'];
    }
    if (typeof parsed.patientCount === 'number' && parsed.patientCount > 0) {
      result.patientCount = parsed.patientCount;
    }
    if (Array.isArray(parsed.equipmentNeeds)) {
      result.equipmentNeeds = parsed.equipmentNeeds.filter((x): x is string => typeof x === 'string');
    }
    if (
      typeof parsed.aiSeverityVerdict === 'string' &&
      [
        'pending',
        'wellbeing_support',
        'minor_outpatient',
        'moderate_transport',
        'critical_bed_required',
      ].includes(parsed.aiSeverityVerdict)
    ) {
      result.aiSeverityVerdict =
        parsed.aiSeverityVerdict as AnalyzedIntakePatch['aiSeverityVerdict'];
    }
    if (typeof parsed.aiDecisionReason === 'string' && parsed.aiDecisionReason.trim()) {
      result.aiDecisionReason = parsed.aiDecisionReason.trim();
    }
    if (Array.isArray(parsed.extractedTags)) {
      result.extractedTags = parsed.extractedTags.filter((x): x is string => typeof x === 'string');
    }
    if (typeof parsed.replyText === 'string' && parsed.replyText.trim()) {
      result.replyText = parsed.replyText.trim();
    }
    return result;
  } catch (err) {
    console.warn('Gemini intake extraction fallback:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function synthesizeSoftFemaleVoice(params: {
  text: string;
  language: string;
}): Promise<{ audioBase64: string; mimeType: string } | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: params.text,
              speechMetadata: {
                style:
                  'Soft, gentle, warm, soothing Indian female healthcare coordinator voice speaking calmly and empathetically',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) return null;
    return { audioBase64: base64Audio, mimeType: 'audio/wav' };
  } catch (err) {
    console.warn('Gemini TTS fallback:', err instanceof Error ? err.message : err);
    return null;
  }
}
