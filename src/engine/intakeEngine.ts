import { LOCALIZED_TEMPLATES } from '../data/languages';
import { REGIONAL_AMBULANCES, REGIONAL_HOSPITALS } from '../data/regionalResources';
import {
  AiGateStatus,
  AmbulanceUnit,
  CallerRole,
  ComputedCoordinationPlan,
  DispatchPriority,
  FollowUpStep,
  HospitalFacility,
  HospitalMatch,
  IncidentCategory,
  IntakeData,
  SupportedLanguage,
} from '../types/coordination';

export const NON_DIAGNOSTIC_NOTICE =
  'Vanya coordinates emergency dispatch, ambulance routing, and hospital resource matching. It does not diagnose conditions, prescribe treatment, or replace professional medical judgment.';

export function createInitialIntake(): IntakeData {
  return {
    callerName: '',
    callerPhone: '',
    callerRole: 'family_bystander',
    locationAddress: '',
    accessNotes: '',
    incidentCategory: 'unknown',
    incidentSummary: '',
    consciousnessStatus: 'unknown',
    breathingStatus: 'unknown',
    patientCount: 1,
    equipmentNeeds: [],
    aiSeverityVerdict: 'pending',
    aiDecisionReason: '',
  };
}

const CATEGORY_LABELS: Record<IncidentCategory | 'unknown', string> = {
  respiratory_support: 'Respiratory Support Request',
  cardiac_transport: 'Cardiac / Chest Distress Routing',
  trauma_injury: 'Trauma / Injury Transport',
  maternal_transfer: 'Maternal / Obstetric Coordination',
  neurological_protocol: 'Neurological Rapid Transport',
  interfacility_transfer: 'Inter-Facility Patient Transfer',
  mental_wellbeing: 'Mental Wellbeing & Emotional Support',
  general_urgent: 'Urgent Medical Transport',
  unknown: 'Companion & Triage Ready',
};

export function getCategoryLabel(category: IncidentCategory | 'unknown'): string {
  return CATEGORY_LABELS[category];
}

export type HospitalRegion = 'Delhi' | 'Haryana' | 'UP' | 'Chandigarh' | 'Punjab';

export const HOSPITAL_REGIONS: HospitalRegion[] = [
  'Delhi',
  'Haryana',
  'UP',
  'Chandigarh',
  'Punjab',
];

export function getHospitalRegion(zone: string): HospitalRegion {
  if (/chandigarh/i.test(zone)) return 'Chandigarh';
  if (/punjab/i.test(zone)) return 'Punjab';
  if (/haryana/i.test(zone)) return 'Haryana';
  if (/\bup\b|uttar\s+pradesh/i.test(zone)) return 'UP';
  return 'Delhi';
}

export const NON_NAME_WORDS = new Set([
  // English prepositions, pronouns, verbs & fillers
  'i', 'we', 'you', 'he', 'she', 'they', 'my', 'our', 'your', 'in', 'at', 'on', 'from', 'to', 'near',
  'by', 'for', 'of', 'with', 'and', 'or', 'the', 'a', 'an', 'this', 'that', 'here', 'there', 'side',
  'live', 'living', 'stay', 'staying', 'located', 'based', 'residing', 'calling', 'speaking', 'talking',
  'having', 'have', 'has', 'need', 'want', 'help', 'emergency', 'urgent', 'very', 'mild', 'slight',
  'fine', 'okay', 'ok', 'not', 'no', 'yes', 'please', 'sorry', 'namaste', 'hello', 'hi', 'hey',
  'unknown', 'none', 'null', 'na', 'n/a', 'patient', 'injured', 'sick', 'unwell', 'dizzy', 'confused',
  // Hinglish pronouns, postpositions, verbs & symptoms
  'main', 'mai', 'hum', 'mera', 'meri', 'mere', 'hamara', 'hamari', 'mein', 'me', 'mei', 'se', 'par',
  'pe', 'ko', 'ka', 'ki', 'ke', 'aur', 'ya', 'hai', 'hain', 'h', 'hoon', 'hu', 'ho', 'tha', 'thi', 'the',
  'bol', 'raha', 'rahi', 'rahe', 'rehta', 'rehti', 'rehte', 'rehte', 'baat', 'kar', 'ghar', 'pata',
  'address', 'location', 'phone', 'number', 'bhai', 'behen', 'papa', 'mummy', 'maa', 'dad', 'mom',
  'father', 'mother', 'friend', 'theek', 'thik', 'bilkul', 'abhi', 'yahan', 'wahan', 'bahut', 'thoda',
  'halka', 'saans', 'sans', 'hosh', 'behosh', 'dard', 'bukhar', 'zukam', 'jukam', 'sardi', 'khansi',
  'chot', 'khoon', 'khun', 'dikkat', 'haan', 'nahi', 'nhi', 'mat', 'kya', 'kaun', 'kahan',
  // Roles & facility words
  'hospital', 'clinic', 'nurse', 'doctor', 'physician', 'staff', 'coordinator', 'नर्स',
  // Delhi, Haryana, UP, Chandigarh & Punjab localities / street words
  'karol', 'bagh', 'delhi', 'new', 'patel', 'nagar', 'connaught', 'place', 'saket', 'rohini',
  'dwarka', 'okhla', 'indiranagar', 'lajpat', 'rajouri', 'garden', 'janakpuri', 'pitampura',
  'vasant', 'kunj', 'vihar', 'mayur', 'preet', 'laxmi', 'kalkaji', 'malviya', 'hauz', 'khas',
  'greater', 'kailash', 'mukherjee', 'paharganj', 'punjabi', 'green', 'park', 'dilshad', 'shahdara',
  'model', 'town', 'civil', 'lines', 'kamla', 'tilak', 'uttam', 'paschim', 'shalimar', 'vikaspuri',
  'palam', 'mehrauli', 'chhatarpur', 'sarita', 'jangpura', 'govindpuri', 'mahipalpur', 'chanakyapuri',
  'moti', 'rk', 'puram', 'lodhi', 'ito', 'kashmere', 'anand', 'krishna', 'noida', 'gurgaon',
  'gurugram', 'faridabad', 'ghaziabad', 'rajinder', 'rajendra', 'subhash', 'chandni', 'chowk',
  'rajiv', 'ansari', 'safdarjung', 'aiims', 'ganga', 'ram', 'max', 'apollo', 'rml', 'lnjp',
  'haryana', 'rohtak', 'karnal', 'panipat', 'panchkula', 'ambala', 'sonipat', 'sonepat', 'hisar',
  'kurukshetra', 'manesar', 'bahadurgarh', 'ballabgarh', 'medanta', 'artemis', 'fortis',
  'up', 'uttar', 'pradesh', 'lucknow', 'gomti', 'hazratganj', 'varanasi', 'banaras', 'benaras',
  'agra', 'meerut', 'kanpur', 'prayagraj', 'allahabad', 'mathura', 'aligarh', 'indirapuram',
  'vaishali', 'kaushambi', 'sgpgi', 'kgmu', 'bhu',
  'chandigarh', 'pgimer', 'manimajra', 'tricity',
  'punjab', 'mohali', 'kharar', 'zirakpur', 'ludhiana', 'amritsar', 'jalandhar', 'patiala',
  'bathinda', 'bhatinda', 'phagwara', 'hoshiarpur', 'pathankot', 'sangrur', 'sarabha', 'dmch', 'cmc',
  'enclave', 'extension', 'colony', 'phase', 'pocket', 'sector', 'block', 'road', 'rd', 'street',
  'lane', 'marg', 'gali', 'metro', 'station', 'pillar', 'gate', 'tower', 'complex', 'house',
  'flat', 'plot', 'floor', 'manzil', 'outer', 'ring', 'mg', 'service',
]);

const KNOWN_LOCALITIES_PATTERN =
  '(?:karol\\s+bagh|connaught\\s+place|patel\\s+nagar|lajpat\\s+nagar|rajouri\\s+garden|punjabi\\s+bagh|janakpuri|pitampura|vasant\\s+kunj|vasant\\s+vihar|mayur\\s+vihar|preet\\s+vihar|laxmi\\s+nagar|krishna\\s+nagar|kalkaji|malviya\\s+nagar|hauz\\s+khas|greater\\s+kailash|mukherjee\\s+nagar|paharganj|south\\s+extension|green\\s+park|dilshad\\s+garden|shahdara|model\\s+town|civil\\s+lines|kamla\\s+nagar|tilak\\s+nagar|uttam\\s+nagar|paschim\\s+vihar|shalimar\\s+bagh|vikaspuri|palam|mehrauli|chhatarpur|sarita\\s+vihar|east\\s+of\\s+kailash|jangpura|govindpuri|mahipalpur|chanakyapuri|moti\\s+bagh|rk\\s+puram|lodhi\\s+road|kashmere\\s+gate|anand\\s+vihar|chandni\\s+chowk|rajiv\\s+chowk|rajinder\\s+nagar|rajendra\\s+nagar|subhash\\s+nagar|safdarjung\\s+enclave|safdarjung|ansari\\s+nagar|saket|rohini|dwarka|okhla|aiims|indiranagar|mg\\s+road|outer\\s+ring\\s+road|greater\\s+noida|noida|gurugram|gurgaon|cyber\\s+city|sohna\\s+road|manesar|faridabad|ballabgarh|rohtak|bahadurgarh|karnal|panipat|kurukshetra|sonipat|sonepat|panchkula|ambala|hisar|haryana|ghaziabad|indirapuram|vaishali|kaushambi|meerut|agra|mathura|lucknow|gomti\\s+nagar|hazratganj|kanpur|varanasi|banaras|prayagraj|allahabad|uttar\\s+pradesh|chandigarh|pgimer|manimajra|mohali|kharar|zirakpur|ludhiana|sarabha\\s+nagar|ferozepur\\s+road|amritsar|majitha\\s+road|jalandhar|phagwara|patiala|bathinda|bhatinda|punjab)';

export function cleanLocationCandidate(raw: string): string {
  return raw
    .replace(
      /^(?:i\s+live\s+in|we\s+live\s+in|i'm\s+living\s+in|living\s+in|staying\s+(?:in|at)|located\s+(?:in|at)|based\s+in|my\s+address\s+is|address\s+is|location\s+is|mera\s+address|hamara\s+address|meri\s+location|hamara\s+ghar|mera\s+ghar|address|location|pata|at|in|near|outside|from|mere\s+\w+\s+ko|ko)\s+/i,
      ''
    )
    .replace(/\s+(?:par|pe|mein|me|mei|ke\s+paas|ke\s+samne|ke\s+saamne|se|hai|h)$/i, '')
    .replace(/^(?:hai|is|:|-)\s+/i, '')
    .trim();
}

function isInvalidLocationPhrase(loc: string): boolean {
  if (!loc || loc.length < 3) return true;
  if (
    /^(?:i\s+live|live|pain|breathing|conscious|saans|sans|dikkat|hosh|trouble|hospital|clinic|home|ghar|hindi|english|hinglish|morning|night|shock|danger|unknown|none|not\s+provided|n\/a)$/i.test(
      loc
    )
  ) {
    return true;
  }
  return /\b(hain|rahe|raha|rahi|kar\s+rahe|saans|sans|dikkat|hosh|baat|oxygen|chahiye|mild|cold|fever|bukhar|zukam|sardi|khansi|headache|sar\s+dard|pain|dard|chest|bleeding|khoon|accident|unconscious|behosh)\b/i.test(
    loc
  );
}

export function sanitizeCallerNameCandidate(raw: string, currentLocation = ''): string {
  const trailingStop = new Set([
    'hai', 'h', 'hoon', 'hu', 'hain', 'bol', 'se', 'calling', 'speaking', 'here', 'this', 'side',
    'and', 'aur', 'from', 'ka', 'ki', 'ke', 'ko', 'par', 'me', 'mein', 'mei', 'in', 'at', 'है', 'हूँ',
  ]);
  const parts = raw
    .trim()
    .replace(/[.,!?;:।]+$/g, '')
    .split(/\s+/)
    .filter(Boolean);

  // Strip leading copulas like "hai" / "is" if accidentally captured
  while (parts.length > 0 && /^(?:is|hai|h)$/i.test(parts[0])) {
    parts.shift();
  }
  // Strip trailing connectors/copulas/non-name words
  while (parts.length > 0 && (trailingStop.has(parts[parts.length - 1].toLowerCase()) || NON_NAME_WORDS.has(parts[parts.length - 1].toLowerCase()))) {
    parts.pop();
  }
  if (parts.length === 0) return '';

  // Allow title + 1-2 name parts max
  const clipped = parts.slice(0, /^dr\.?$/i.test(parts[0]) ? 3 : 2);
  const tokensLower = clipped.map((p) => p.toLowerCase().replace(/\./g, ''));

  // Reject if all non-title tokens are blocked words or overlap location tokens
  const substantive = tokensLower.filter((t) => !['dr', 'mr', 'mrs', 'ms'].includes(t));
  if (substantive.length === 0) return '';
  if (substantive.some((t) => NON_NAME_WORDS.has(t))) return '';
  if (substantive.some((t) => /\d/.test(t))) return '';

  const candidate = clipped.join(' ').replace(/\./g, '');
  if (candidate.length < 2) return '';

  if (currentLocation) {
    const locLower = currentLocation.toLowerCase();
    if (locLower === candidate.toLowerCase() || substantive.every((t) => locLower.includes(t))) {
      return '';
    }
  }

  return /^[a-z\s]+$/i.test(candidate)
    ? candidate.replace(/\b\w/g, (c) => c.toUpperCase())
    : candidate;
}

export function extractIntakeFromUtterance(
  rawText: string,
  prev: IntakeData
): { updated: IntakeData; extractedTags: string[] } {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const updated: IntakeData = {
    ...prev,
    equipmentNeeds: [...prev.equipmentNeeds],
  };
  const tags: string[] = [];

  // 1. Caller role detection
  let detectedRole: CallerRole | null = null;
  if (/\b(i am the patient|happening to me|mujhe|mere ko|for myself)\b/i.test(lower)) {
    detectedRole = 'patient';
  } else if (
    /\b(nurse|doctor|dr\.?|physician|ward|clinic|hospital|transferring|shifting\s+patient|coordinator|admin)\b/i.test(
      lower
    ) ||
    /(नर्स|डॉक्टर|अस्पताल से|ட்ரான்ஸ்ஃபர்)/i.test(text)
  ) {
    detectedRole = 'hospital_staff';
  } else if (
    /\b(father|mother|papa|mummy|maa|dad|mom|wife|husband|son|daughter|bhai|behen|friend|bystander)\b/i.test(
      lower
    ) ||
    /(पिताजी|माताजी|भाई|தந்தை|నాన్న|বাবা|वडिलांना|ತಂದೆ|അച്ഛൻ)/.test(text)
  ) {
    detectedRole = 'family_bystander';
  }
  if (detectedRole && detectedRole !== prev.callerRole) {
    updated.callerRole = detectedRole;
    tags.push(`Role: ${detectedRole.replace('_', ' ')}`);
  }

  // 2. Location / address extraction FIRST so places like "I live in Karol Bagh" never bleed into callerName
  const trailingRegion =
    '(?:new\\s+delhi|delhi|haryana|punjab|chandigarh|uttar\\s+pradesh|up|noida|greater\\s+noida|gurgaon|gurugram|faridabad|ghaziabad|lucknow|varanasi|agra|meerut|ludhiana|amritsar|mohali|jalandhar|patiala|bathinda|rohtak|karnal|panchkula)';

  const explicitAddressMatch =
    text.match(
      new RegExp(
        `(?:my\\s+address\\s+is|address\\s+is|address\\s*[:=-]|mera\\s+address(?:\\s+hai)?|hamara\\s+address(?:\\s+hai)?|location\\s+is|location\\s*[:=-]|meri\\s+location(?:\\s+hai)?|pata\\s+(?:hai|is)|mera\\s+ghar|hamara\\s+ghar)\\s+([0-9\\p{L}][0-9\\p{L}\\s./#-]{2,65}?(?:\\s*,\\s*${trailingRegion})?)(?=\\s*(?:[,.;!?।]|\\b(?:hai|h|mein|me|mei|par|pe|aur|and)\\b|$))`,
        'iu'
      )
    ) ??
    text.match(
      /(?:ghar|address|location|pata)\s+([0-9\p{L}][0-9\p{L}\s./#-]{2,55}?)\s+(?:mein\s+hai|me\s+hai|mei\s+hai|par\s+hai|hai\b|h\b)/iu
    );

  const liveInMatch = text.match(
    new RegExp(
      `(?:i\\s+live\\s+in|we\\s+live\\s+in|living\\s+in|staying\\s+(?:in|at)|located\\s+(?:in|at)|based\\s+in|i\\s+am\\s+in|i'm\\s+in|i\\s+am\\s+at|i'm\\s+at)\\s+([0-9\\p{L}][0-9\\p{L}\\s./#-]{2,65}?(?:\\s*,\\s*${trailingRegion})?)(?=\\s*(?:[,.;!?।]|\\b(?:and|aur|with|having|have|need|par|pe|mein|me|mei)\\b|$))`,
      'iu'
    )
  );

  const hindiLiveMatch =
    text.match(
      /(?:main|mai|hum|मैं|हम)\s+(?:[\p{L}]{2,20}\s+)?([0-9\p{L}][0-9\p{L}\s,./#-]{2,50}?)\s+(?:mein\s+rehta|me\s+rehta|mei\s+rehta|mein\s+rehti|me\s+rehti|mei\s+rehti|mein\s+rehte|me\s+rehte|mei\s+rehte|mein\s+hoon|me\s+hoon|me\s+hu|mein\s+hu|me\s+h|mein\s+h|se\s+bol|se\s+call|में\s+रहता|में\s+रहती|में\s+हूँ)/iu
    ) ??
    text.match(
      /(?:^|[,.!?।]\s*|\b(?:hoon|hu|h|hai|speaking|calling)\s+)([0-9\p{L}][0-9\p{L}\s,./#-]{2,45}?)\s+(?:se\s+(?:bol|call|baat)|ke\s+paas|ke\s+saamne|ke\s+samne|se(?=\s*(?:[,.!?।]|$|\band\b|\baur\b|\bmere\b|\bmeri\b|\bmy\b)))/iu
    );

  const numberedStreetMatch = text.match(
    new RegExp(
      `\\b((?:(?:sector|block|phase|plot|house|flat)\\s+)?(?:[A-Za-z]-?\\d+[A-Za-z]?\\/\\d+|\\d{1,5}[A-Za-z]?(?:\\/\\d+)?|[A-Za-z]-\\d+)\\s+[\\p{L}0-9\\s,./#-]{0,45}?\\b(?:road|rd|avenue|ave|lane|gali|marg|nagar|bagh|colony|sector|block|garden|vihar|enclave|kunj|park|puram|chowk|market|station|pillar\\s*\\d+|${KNOWN_LOCALITIES_PATTERN})(?:\\s*,?\\s*${trailingRegion})?)`,
      'iu'
    )
  );

  const knownLocalityMatch = text.match(
    new RegExp(
      `\\b((?:sector\\s*\\d+[a-z]?\\s+${KNOWN_LOCALITIES_PATTERN}|${KNOWN_LOCALITIES_PATTERN}(?:\\s+(?:sector\\s*\\d+[a-z]?|block\\s*[a-z0-9]+|phase\\s*\\d+|metro\\s+station|metro|pillar\\s*\\d+|gomti\\s+nagar|sarabha\\s+nagar|civil\\s+lines|model\\s+town))?|outer\\s+ring\\s+road(?:\\s+metro\\s+pillar\\s*\\d+)?|metro\\s+pillar\\s*\\d+|sector\\s*\\d+[a-z]?\\s+(?:noida|dwarka|rohini|gurgaon|gurugram|faridabad|chandigarh|panchkula|mohali))(?:\\s*,?\\s*${trailingRegion})?)`,
      'iu'
    )
  );

  const generalLocMatch = !updated.locationAddress
    ? text.match(
        /(?:in|at|near|outside|from|ke\s+paas)\s+([0-9\p{L}][0-9\p{L}\s,./#-]{3,60}?)(?=(?:\.|,|;|।|\band\b|\baur\b|\bpar\b|\bpe\b|\bmein\b|\bme\b|\bke\b|\bhe\b|\bshe\b|\bplease\b|$))/iu
      )
    : null;

  const rawLoc =
    explicitAddressMatch?.[1] ??
    liveInMatch?.[1] ??
    numberedStreetMatch?.[1] ??
    knownLocalityMatch?.[1] ??
    hindiLiveMatch?.[1] ??
    generalLocMatch?.[1] ??
    '';

  if (rawLoc) {
    const loc = cleanLocationCandidate(rawLoc);
    if (!isInvalidLocationPhrase(loc)) {
      updated.locationAddress = loc.replace(/\b\w/g, (c) => c.toUpperCase());
      tags.push(`Location: ${updated.locationAddress}`);
    }
  } else if (
    !updated.locationAddress &&
    /(रोड|नगर|मार्ग|गेट|पिलर|ரோடு|నగర్|রোড|ರೋಡ್|റോഡ്)/.test(text)
  ) {
    const cleaned = cleanLocationCandidate(
      text.replace(/^(namaste|hello|hi)[,!\s]*/i, '').trim()
    );
    if (cleaned.length >= 3) {
      updated.locationAddress = cleaned.length > 72 ? `${cleaned.slice(0, 72)}...` : cleaned;
      tags.push(`Location: ${updated.locationAddress}`);
    }
  }

  // 3. Caller name extraction (English + Hinglish + regional intros; never captures places, verbs, or symptoms)
  const explicitNameMatch = text.match(
    /(?:my\s+name(?:\s+is)?|mera\s+naam(?:\s+hai|\s+h)?|mera\s+name(?:\s+is|\s+hai|\s+h)?|naam(?:\s+hai|\s+h)?|name\s+(?:is|hai)|call\s+me|myself|मेरा\s+नाम|என்\s+பெயர்|నా\s+పేరు|আমার\s+নাম|माझं\s+नाव|ನನ್ನ\s+ಹೆಸರು|എന്റെ\s+പേര്)\s+((?:dr\.?\s+|mr\.?\s+|mrs\.?\s+|ms\.?\s+)?[\p{L}.]+(?:\s+[\p{L}]+){0,2})/iu
  );
  const hinglishSpeakerMatch = text.match(
    /(?:^|[.!?,।]\s*|\baur\s+|\band\s+)(?:main|mai|hum)\s+((?:dr\.?\s+)?[\p{L}.]+(?:\s+[\p{L}]+)?)(?=\s+(?:bol\s+rah|bol\s+rhi|baat\s+kar|speaking|calling|hoon\b|hu\b|h\b|from\b))/iu
  );
  const englishSpeakerMatch = text.match(
    /(?:^|[.!?,]\s*|\band\s+|\baur\s+)(?:this\s+is|i\s+am|i'm|im)\s+((?:dr\.?\s+)?[\p{L}.]+(?:\s+[\p{L}]+)?)(?=\s*(?:calling|speaking|here|this\s+side|from\b|and\b|aur\b|,|\.|!|$))/iu
  );
  const trailingSpeakerMatch = text.match(
    /(?:^|[.!?,]\s*)((?:dr\.?\s+)?[\p{L}.]+(?:\s+[\p{L}]+)?)\s+(?:speaking|this\s+side|bol\s+raha|bol\s+rahi)(?:\s+(?:hoon|hu|hain|h))?(?=\s|[,.!]|$)/iu
  );

  const nameCandidates = [
    { raw: explicitNameMatch?.[1], isExplicitOverride: true },
    { raw: hinglishSpeakerMatch?.[1], isExplicitOverride: false },
    { raw: englishSpeakerMatch?.[1], isExplicitOverride: false },
    { raw: trailingSpeakerMatch?.[1], isExplicitOverride: false },
  ];

  for (const item of nameCandidates) {
    if (!item.raw) continue;
    const cleanName = sanitizeCallerNameCandidate(item.raw, updated.locationAddress);
    if (cleanName && (!updated.callerName || item.isExplicitOverride)) {
      updated.callerName = cleanName;
      tags.push(`Caller: ${updated.callerName}`);
      break;
    }
  }

  // 4. Phone number extraction
  const phoneMatch = text.match(/(?:\+?\d[\d\s-]{7,14}\d)/);
  if (phoneMatch) {
    updated.callerPhone = phoneMatch[0].trim();
    tags.push(`Phone: ${updated.callerPhone}`);
  }

  // 5. Gate / access notes
  if (
    /\b(gate|pin|code|floor|manzil|elevator|lift|lobby|entrance|stair|back door|security|ramp|service lane)\b/i.test(
      lower
    ) ||
    /(गेट|लिफ्ट|मंजिल|கேட்|గేట్|গেট|ಗೇಟ್|ഗേറ്റ്)/.test(text)
  ) {
    updated.accessNotes = text;
    tags.push('Access instructions saved');
  }

  // 6. Patient count
  const countMatch = text.match(
    /\b(\d+|two|three|four|five|do|teen|char|paanch)\s+(?:people|patients|persons|injured|victims|log|logon|लोग|பேர்|మంది|জন)/i
  );
  if (countMatch) {
    const mapWords: Record<string, number> = {
      two: 2,
      do: 2,
      three: 3,
      teen: 3,
      four: 4,
      char: 4,
      five: 5,
      paanch: 5,
    };
    const parsed = mapWords[countMatch[1].toLowerCase()] ?? parseInt(countMatch[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      updated.patientCount = parsed;
      tags.push(`Patients: ${parsed}`);
    }
  }

  // 7. Operational consciousness status
  if (
    /\b(unconscious|not responding|passed out|unresponsive|fainted|behosh|hosh nahi|hosh nhi|hos nahi)\b/i.test(
      lower
    ) ||
    /(बेहोश|सुध नहीं|மயக்கம்|స్పృహ లేదు|অজ্ঞান|बेशुद्ध|ಪ್ರಜ್ಞೆ ಇಲ್ಲ|ബോധമില്ല)/.test(text)
  ) {
    updated.consciousnessStatus = 'unresponsive';
    tags.push('Alertness: Unresponsive');
  } else if (/\b(confused|drowsy|dizzy|chakkar|ghabrahat|slurring)\b/i.test(lower)) {
    updated.consciousnessStatus = 'drowsy_confused';
    tags.push('Alertness: Drowsy/Confused');
  } else if (
    /\b(conscious|awake|talking|responsive|alert|hosh mein|hosh me|hosh mei|hos me|baat kar|dono hosh|woh hosh)\b/i.test(
      lower
    ) ||
    /(होश में|बात कर|சுயநினைவு|స్పృహలో|সচেতন|शुद्धीवर|ಪ್ರಜ್ಞೆಯಲ್ಲಿದ್ದಾರೆ|ബോധമുണ്ട്)/.test(text)
  ) {
    updated.consciousnessStatus = 'awake_responsive';
    tags.push('Alertness: Awake & Responsive');
  }

  // 8. Operational breathing status
  if (
    /\b(not breathing|stopped breathing|can't breathe|cannot breathe|saans ruk|saans band|saans nahi|saans nhi|sans ruk|sans band|sans nahi)\b/i.test(
      lower
    )
  ) {
    updated.breathingStatus = 'severe_distress';
    tags.push('Breathing: Severe distress');
  } else if (
    /\b(short of breath|trouble breathing|difficulty breathing|wheezing|saans lene mein dikkat|saans lene me dikkat|saans phool|saans atak|saans ki dikkat|sans lene|sans phool|sans ki dikkat)\b/i.test(
      lower
    ) ||
    /(सांस लेने में|सांस फूल|மூச்சு|శ్వాస|শ্বাসকষ্ট|श्वास|ಉಸಿರಾಡಲು|ശ്വാസതടസ്സം)/.test(text)
  ) {
    updated.breathingStatus = 'labored_short';
    tags.push('Breathing: Labored');
  } else if (
    /\b(breathing fine|breathing normally|normal breathing|saans normal|saans theek|saans thik|sans normal|sans theek|sans thik)\b/i.test(
      lower
    ) ||
    /(सांस सामान्य|சாதாரணமாக|सामान्य)/.test(text)
  ) {
    updated.breathingStatus = 'normal';
    tags.push('Breathing: Normal');
  }

  // 9. Incident Category & Mental Wellbeing Detection
  const hasSelfHarmCrisis =
    /\b(suicide|suicidal|kill\s+myself|end\s+my\s+life|want\s+to\s+die|harm\s+myself|hurt\s+myself|self[\s-]harm|marna\s+chahta|marna\s+chahti|jeena\s+nahi|khatam\s+karna\s+chahta|khud\s+ko\s+chot)\b/i.test(
      lower
    ) || /(आत्महत्या|मरना चाहता|मरना चाहती|जीना नहीं)/.test(text);

  const hasMentalWellbeingKeywords =
    /\b(stress|stressed|anxiety|anxious|panic|overwhelmed|depressed|depression|lonely|loneliness|sad|crying|burnout|burnt\s+out|insomnia|sleepless|can't\s+sleep|cannot\s+sleep|mental\s+health|wellbeing|therapy|counseling|counselling|tension|pareshan|udaas|udas|akela|akeli|mann\s+bhari|mann\s+udaas|mann\s+nahi|neend\s+nahi|thak\s+gaya|thak\s+gayi|rona\s+aa|exam\s+pressure|work\s+pressure|heart\s+heavy|just\s+talk|baat\s+karni|dil\s+halka|scared|worried|nervous|hopeless|low\s+mood)\b/i.test(
      lower
    ) || /(तनाव|चिंता|उदास|अकेला|अकेली|नींद नहीं|परेशान|मानसिक)/.test(text);

  const hasMinorKeywords =
    /\b(mild\s+fever|light\s+fever|low\s+fever|fever|cold|common\s+cold|cough|sore\s+throat|runny\s+nose|sneezing|headache|slight\s+headache|mild\s+pain|body\s+ache|body\s+pain|fatigue|weakness|acidity|gas|stomach\s+ache|small\s+cut|minor\s+cut|scratch|bruise|sprain|routine|checkup|check-up|zukam|zukhaam|jukam|sardi|khansi|halka\s+bukhar|bukhar|bukhaar|sar\s+dard|sir\s+dard|pet\s+dard|thakan|choti\s+chot)\b/i.test(
      lower
    ) || /(जुकाम|सर्दी|खांसी|हल्का बुखार|सिर दर्द|चेकअप)/.test(text);

  const hasRespiratoryTrigger =
    /\b(oxygen|o2|asthma|respiratory|ventilator)\b/i.test(lower) ||
    updated.breathingStatus === 'labored_short' ||
    updated.breathingStatus === 'severe_distress' ||
    /(ऑक्सीजन|ஆக்சிஜன்|ఆక్సిజన్|অক্সিজেন|ऑक्सिजन|ಆಕ್ಸಿಜನ್|ഓക്സിജൻ|सांस लेने में|सांस फूल)/.test(text);

  const hasMedicalIssueKeyword =
    /\b(help|madad|emergency|ambulance|urgent|beemar|bimar|pain|dard|sick|problem|dikkat|issue|tabiyat|behosh|unconscious|chakkar)\b/i.test(
      lower
    );

  let nextCategory: IncidentCategory | null = null;
  if (hasSelfHarmCrisis) {
    nextCategory = 'mental_wellbeing';
  } else if (
    /\b(transfer|inter-facility|interfacility|shift karna|shifting patient|another hospital|to aiims|to safdarjung|to ganga ram)\b/i.test(
      lower
    ) ||
    /(ट्रांसफर|शिफ्ट)/.test(text)
  ) {
    nextCategory = 'interfacility_transfer';
  } else if (
    /\b(pregnant|labor|contractions|obstetric|maternal|delivery|baccha)\b/i.test(lower)
  ) {
    nextCategory = 'maternal_transfer';
  } else if (
    /\b(chest pain|chest tightness|heart|palpitations|cardiac|seene mein dard|seene me dard|chaati mein dard|chaati me dard|dil mein dard)\b/i.test(
      lower
    ) ||
    /(सीने में दर्द)/.test(text)
  ) {
    nextCategory = 'cardiac_transport';
  } else if (hasRespiratoryTrigger) {
    nextCategory = 'respiratory_support';
  } else if (
    /\b(accident|crash|collision|fall|fell|fracture|bleeding|burn|trauma|injury|chot|khoon|khun|gir gaye|gir gaya|gir gayi)\b/i.test(
      lower
    ) ||
    /(दुर्घटना|घायल|खून|चोट|விபத்து|ரத்தம்|గాయం|আঘাত|दुखापत|ಗಾಯ|പരിക്ക്)/.test(text)
  ) {
    nextCategory = 'trauma_injury';
  } else if (/\b(stroke|numbness|facial droop|seizure|mirgi|slurred)\b/i.test(lower)) {
    nextCategory = 'neurological_protocol';
  } else if (hasMentalWellbeingKeywords) {
    nextCategory = 'mental_wellbeing';
  } else if (updated.incidentCategory === 'unknown' && (hasMinorKeywords || hasMedicalIssueKeyword)) {
    nextCategory = 'general_urgent';
  }

  if (nextCategory && nextCategory !== updated.incidentCategory) {
    updated.incidentCategory = nextCategory;
    tags.push(`Mode: ${CATEGORY_LABELS[nextCategory]}`);
  }

  const hasCriticalFlag =
    hasSelfHarmCrisis ||
    updated.consciousnessStatus === 'unresponsive' ||
    updated.consciousnessStatus === 'drowsy_confused' ||
    updated.breathingStatus === 'severe_distress' ||
    updated.breathingStatus === 'labored_short' ||
    updated.patientCount > 1 ||
    [
      'respiratory_support',
      'cardiac_transport',
      'trauma_injury',
      'maternal_transfer',
      'neurological_protocol',
      'interfacility_transfer',
    ].includes(updated.incidentCategory);

  const isMentalWellbeingOnly =
    (hasMentalWellbeingKeywords || updated.incidentCategory === 'mental_wellbeing') &&
    !hasCriticalFlag;
  const isMinorOutpatientOnly = hasMinorKeywords && !hasCriticalFlag && !isMentalWellbeingOnly;

  // 10. Resource & equipment requirements
  const addNeed = (need: string) => {
    if (!updated.equipmentNeeds.includes(need)) {
      updated.equipmentNeeds.push(need);
      tags.push(`Resource: ${need}`);
    }
  };
  if (hasRespiratoryTrigger) {
    addNeed('Oxygen Support');
  }
  if (!isMinorOutpatientOnly && !isMentalWellbeingOnly && (/\b(icu|intensive care|critical bed)\b/i.test(lower) || /(आईसीयू)/.test(text))) {
    addNeed('ICU Bed');
  }
  if (/\b(ventilator|intubated)\b/i.test(lower) || /(वेंटिलेटर)/.test(text)) {
    addNeed('Ventilator');
  }
  if (
    /\b(trauma|bleeding|fracture|accident|crash|chot|khoon)\b/i.test(lower) ||
    /(खून|दुर्घटना|ரத்தம்)/.test(text)
  ) {
    addNeed('Trauma Bay');
  }
  if (/\b(wheelchair|stretcher|cannot walk|can't walk|chal nahi)\b/i.test(lower)) {
    addNeed('Stretcher Crew');
  }
  if (/\b(blood|hemorrhage|transfusion|khoon)\b/i.test(lower)) {
    addNeed('Blood Bank Access');
  }
  if (/\b(maternity|obstetric|pregnant|neonatal)\b/i.test(lower)) {
    addNeed('Maternal/NICU');
  }

  // 10b. Deterministic AI Gate Severity Verdict
  if (hasSelfHarmCrisis) {
    updated.aiSeverityVerdict = 'critical_bed_required';
    updated.aiDecisionReason =
      'Immediate emotional safety crisis detected. 24x7 crisis helplines shared and urgent Bed Allotment / SOS support unlocked.';
    tags.push('Crisis Support Active');
  } else if (isMentalWellbeingOnly) {
    updated.aiSeverityVerdict = 'wellbeing_support';
    updated.aiDecisionReason =
      'Friendly mental wellbeing support mode is active. Hospital beds remain calmly on hold unless a medical emergency arises.';
    tags.push('Wellbeing Companion Active');
  } else if (isMinorOutpatientOnly) {
    updated.aiSeverityVerdict = 'minor_outpatient';
    updated.aiDecisionReason =
      'Low-acuity symptoms reported without breathing distress, altered alertness, or major trauma. Hospital beds & emergency dispatch are held for critical crisis patients.';
    tags.push('AI Gate: Minor Issue (Beds Held)');
  } else if (hasCriticalFlag) {
    const coreChecksDone =
      Boolean(updated.locationAddress) &&
      (updated.consciousnessStatus === 'unresponsive' ||
        updated.breathingStatus === 'severe_distress' ||
        (updated.consciousnessStatus !== 'unknown' && updated.breathingStatus !== 'unknown'));
    const needsHospitalBed =
      updated.consciousnessStatus === 'unresponsive' ||
      updated.consciousnessStatus === 'drowsy_confused' ||
      updated.breathingStatus === 'severe_distress' ||
      updated.breathingStatus === 'labored_short' ||
      updated.patientCount > 1 ||
      updated.incidentCategory === 'cardiac_transport' ||
      updated.incidentCategory === 'neurological_protocol' ||
      updated.incidentCategory === 'maternal_transfer' ||
      updated.incidentCategory === 'interfacility_transfer' ||
      updated.incidentCategory === 'respiratory_support' ||
      updated.equipmentNeeds.some((e) =>
        ['ICU Bed', 'Ventilator', 'Trauma Bay', 'Blood Bank Access', 'Maternal/NICU', 'Oxygen Support'].includes(e)
      );

    if (coreChecksDone) {
      updated.aiSeverityVerdict = needsHospitalBed ? 'critical_bed_required' : 'moderate_transport';
      updated.aiDecisionReason = needsHospitalBed
        ? 'Verified high-acuity emergency criteria. Ambulance dispatch and hospital Bed Allotment unlocked.'
        : 'Verified transport need without critical bed triggers. Ambulance transport unlocked while ICU beds remain conserved.';
    } else if (
      updated.aiSeverityVerdict === 'minor_outpatient' ||
      updated.aiSeverityVerdict === 'wellbeing_support'
    ) {
      updated.aiSeverityVerdict = 'pending';
      updated.aiDecisionReason = '';
    }
  } else if (
    updated.incidentCategory === 'general_urgent' &&
    updated.locationAddress &&
    updated.consciousnessStatus !== 'unknown' &&
    updated.breathingStatus !== 'unknown' &&
    updated.aiSeverityVerdict !== 'minor_outpatient'
  ) {
    updated.aiSeverityVerdict = 'moderate_transport';
    updated.aiDecisionReason =
      'Verified urgent transport intake with normal alertness and breathing. Ambulance dispatch available; critical inpatient beds remain on hold.';
  }

  // 11. Concise summary
  if (
    !updated.incidentSummary &&
    !/^(yes|no|haan|nahi|okay|ok|hello|hi|namaste|sure|thanks|shukriya)$/i.test(lower)
  ) {
    updated.incidentSummary = text.length > 120 ? `${text.slice(0, 120)}...` : text;
  } else if (
    updated.incidentSummary &&
    text.length > 20 &&
    !updated.incidentSummary.includes(text.slice(0, 20))
  ) {
    updated.incidentSummary = `${updated.incidentSummary} · ${text.slice(0, 80)}`;
  }

  return { updated, extractedTags: tags };
}

const REGIONAL_LOCALITIES: Array<{ keywords: string[]; lat: number; lng: number }> = [
  // Delhi
  { keywords: ['karol bagh', 'patel nagar', 'rajendra place', 'rajinder nagar', 'pusa road', 'blk'], lat: 28.6512, lng: 77.1905 },
  { keywords: ['connaught', 'cp', 'janpath', 'mandi house', 'rml', 'paharganj'], lat: 28.6315, lng: 77.2167 },
  { keywords: ['aiims', 'safdarjung', 'south ex', 'hauz khas', 'green park', 'ansari nagar', 'lajpat nagar'], lat: 28.5672, lng: 77.2100 },
  { keywords: ['saket', 'malviya nagar', 'mehrauli', 'chhatarpur', 'vasant kunj'], lat: 28.5276, lng: 77.2119 },
  { keywords: ['sarita vihar', 'apollo', 'okhla', 'jasola', 'kalkaji', 'govindpuri'], lat: 28.5409, lng: 77.2834 },
  { keywords: ['old delhi', 'delhi gate', 'chandni chowk', 'ito', 'lnjp', 'kashmere gate'], lat: 28.6383, lng: 77.2392 },
  { keywords: ['model town', 'rohini', 'pitampura', 'civil lines delhi', 'kamla nagar', 'shalimar bagh'], lat: 28.7024, lng: 77.1932 },
  { keywords: ['dwarka', 'uttam nagar', 'janakpuri', 'palam', 'vikaspuri'], lat: 28.5921, lng: 77.0460 },
  { keywords: ['rajouri garden', 'punjabi bagh', 'tilak nagar', 'paschim vihar'], lat: 28.6422, lng: 77.1160 },
  { keywords: ['mayur vihar', 'laxmi nagar', 'preet vihar', 'anand vihar', 'east delhi'], lat: 28.6250, lng: 77.2950 },

  // Haryana
  { keywords: ['gurugram', 'gurgaon', 'cyber city', 'dlf', 'sohna road', 'manesar', 'medanta', 'artemis'], lat: 28.4595, lng: 77.0266 },
  { keywords: ['faridabad', 'ballabgarh', 'nit faridabad', 'neharpar'], lat: 28.4089, lng: 77.3178 },
  { keywords: ['rohtak', 'pgims rohtak', 'bahadurgarh', 'jhajjar'], lat: 28.8955, lng: 76.6066 },
  { keywords: ['karnal', 'panipat', 'kurukshetra', 'sonipat', 'sonepat'], lat: 29.6857, lng: 76.9905 },
  { keywords: ['panchkula', 'ambala', 'pinjore', 'kalka'], lat: 30.6942, lng: 76.8606 },
  { keywords: ['hisar', 'bhiwani', 'sirsa', 'rewari', 'haryana'], lat: 29.1492, lng: 75.7217 },

  // Uttar Pradesh (UP)
  { keywords: ['greater noida', 'noida', 'sector 62', 'sector 18 noida', 'sector 128'], lat: 28.5700, lng: 77.3500 },
  { keywords: ['ghaziabad', 'indirapuram', 'kaushambi', 'vaishali', 'raj nagar'], lat: 28.6692, lng: 77.4538 },
  { keywords: ['meerut', 'modinagar', 'hapur', 'muzaffarnagar', 'saharanpur'], lat: 28.9845, lng: 77.7064 },
  { keywords: ['agra', 'mathura', 'vrindavan', 'aligarh', 'firozabad'], lat: 27.1767, lng: 78.0081 },
  { keywords: ['lucknow', 'gomti nagar', 'hazratganj', 'alambagh', 'sgpgi', 'kgmu', 'kanpur', 'ayodhya'], lat: 26.8467, lng: 80.9462 },
  { keywords: ['varanasi', 'banaras', 'benaras', 'kashi', 'bhu', 'prayagraj', 'allahabad', 'gorakhpur'], lat: 25.3176, lng: 82.9739 },
  { keywords: ['uttar pradesh', ' up '], lat: 26.8467, lng: 80.9462 },

  // Chandigarh
  { keywords: ['chandigarh', 'pgimer', 'sector 17', 'sector 32', 'sector 16', 'sector 22', 'sector 35', 'manimajra', 'tricity'], lat: 30.7333, lng: 76.7794 },

  // Punjab
  { keywords: ['mohali', 'kharar', 'zirakpur', 'derabassi', 'phase 8 mohali'], lat: 30.7046, lng: 76.7179 },
  { keywords: ['ludhiana', 'dmch', 'cmc ludhiana', 'sarabha nagar', 'ferozepur road', 'khanna'], lat: 30.9010, lng: 75.8573 },
  { keywords: ['amritsar', 'golden temple', 'majitha road', 'ranjit avenue', 'tarn taran', 'pathankot', 'gurdaspur'], lat: 31.6340, lng: 74.8723 },
  { keywords: ['jalandhar', 'phagwara', 'kapurthala', 'hoshiarpur', 'moga'], lat: 31.3260, lng: 75.5762 },
  { keywords: ['patiala', 'rajindra', 'sangrur', 'rajpura', 'nabha'], lat: 30.3398, lng: 76.3869 },
  { keywords: ['bathinda', 'bhatinda', 'mansa', 'muktsar', 'faridkot', 'firozpur', 'abohar'], lat: 30.2110, lng: 74.9455 },
  { keywords: ['punjab'], lat: 30.9010, lng: 75.8573 },

  // Fallback Delhi
  { keywords: ['new delhi', 'delhi', 'ncr', 'indiranagar', 'mg road', 'outer ring'], lat: 28.6315, lng: 77.2090 },
];

export function geocodeLocationCoords(address: string): { lat: number; lng: number } {
  const padded = ` ${address.toLowerCase()} `;
  for (const loc of REGIONAL_LOCALITIES) {
    if (loc.keywords.some((k) => padded.includes(k))) {
      return { lat: loc.lat, lng: loc.lng };
    }
  }
  return { lat: 28.6315, lng: 77.2090 };
}

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateTravelMinutes(distanceKm: number): number {
  if (distanceKm <= 25) {
    return Math.max(4, Math.round((distanceKm / 28) * 60));
  }
  return Math.max(30, Math.round(54 + ((distanceKm - 25) / 55) * 60));
}

function scoreDistanceProximity(distanceKm: number): number {
  if (distanceKm <= 5) return 100 - distanceKm * 3;
  if (distanceKm <= 25) return 85 - (distanceKm - 5) * 1.75;
  if (distanceKm <= 80) return 50 - (distanceKm - 25) * 0.7;
  return Math.max(0, 10 - (distanceKm - 80) * 0.05);
}

export function computeCoordinationPlan(
  intake: IntakeData,
  selectedHospitalId: string | null = null,
  completedStepIds: string[] = [],
  liveHospitals?: HospitalFacility[],
  liveAmbulances?: AmbulanceUnit[]
): ComputedCoordinationPlan {
  const hospitalsSource =
    liveHospitals && liveHospitals.length > 0 ? liveHospitals : REGIONAL_HOSPITALS;
  const ambulancesSource =
    liveAmbulances && liveAmbulances.length > 0 ? liveAmbulances : REGIONAL_AMBULANCES;
  const userCoords = geocodeLocationCoords(intake.locationAddress || '');

  let priority: DispatchPriority = 'P2_URGENT_ALS_BLS';
  let priorityLabel = 'Priority 2 · Urgent Coordination';

  if (
    intake.consciousnessStatus === 'unresponsive' ||
    intake.breathingStatus === 'severe_distress' ||
    intake.breathingStatus === 'labored_short' ||
    intake.incidentCategory === 'cardiac_transport' ||
    intake.incidentCategory === 'neurological_protocol' ||
    intake.patientCount > 1
  ) {
    priority = 'P1_IMMEDIATE_ALS';
    priorityLabel = 'Priority 1 · Immediate ALS Dispatch';
  } else if (intake.incidentCategory === 'interfacility_transfer') {
    priority = 'P3_COORDINATED_TRANSFER';
    priorityLabel = 'Priority 3 · Inter-Facility Transfer';
  }

  let recommendedTier: AmbulanceUnit['tier'] = 'BLS';
  if (intake.incidentCategory === 'maternal_transfer') {
    recommendedTier = 'MATERNAL_NEONATAL';
  } else if (
    intake.equipmentNeeds.includes('Ventilator') ||
    intake.incidentCategory === 'interfacility_transfer'
  ) {
    recommendedTier = 'ICU_MOBILE';
  } else if (priority === 'P1_IMMEDIATE_ALS' || intake.equipmentNeeds.includes('Oxygen Support')) {
    recommendedTier = 'ALS';
  }

  const localizedAmbulances = ambulancesSource.map((amb) => {
    if (typeof amb.lat === 'number' && typeof amb.lng === 'number') {
      const distanceKm = Number(
        haversineDistanceKm(userCoords.lat, userCoords.lng, amb.lat, amb.lng).toFixed(1)
      );
      const etaMinutes =
        amb.status === 'available'
          ? Math.max(3, estimateTravelMinutes(distanceKm))
          : amb.etaMinutes;
      return { ...amb, distanceKm, etaMinutes };
    }
    return amb;
  });

  const availableAmbs = localizedAmbulances.filter((a) => a.status === 'available');
  const ambPool = availableAmbs.length > 0 ? availableAmbs : localizedAmbulances;

  // Prefer nearest ambulance in the same locality first; only pick a tier-matched unit if within 6 km of nearest (max 15 km)
  const sortedAmbsByDist = [...ambPool].sort((a, b) => a.distanceKm - b.distanceKm);
  const nearestAmbDist = sortedAmbsByDist[0]?.distanceKm ?? 0;
  const nearbyTierAmb = sortedAmbsByDist.find(
    (a) => a.tier === recommendedTier && a.distanceKm <= Math.min(15, nearestAmbDist + 6)
  );
  const matchedAmbulance = nearbyTierAmb ?? sortedAmbsByDist[0] ?? null;

  const needIcu =
    intake.equipmentNeeds.includes('ICU Bed') || priority === 'P1_IMMEDIATE_ALS';
  const needTrauma =
    intake.incidentCategory === 'trauma_injury' ||
    intake.equipmentNeeds.includes('Trauma Bay');
  const needMaternity = intake.incidentCategory === 'maternal_transfer';

  const matchedHospitals: HospitalMatch[] = hospitalsSource
    .map((hosp) => {
      const distanceKm =
        typeof hosp.lat === 'number' && typeof hosp.lng === 'number'
          ? Number(haversineDistanceKm(userCoords.lat, userCoords.lng, hosp.lat, hosp.lng).toFixed(1))
          : hosp.distanceKm;
      const etaMinutes =
        typeof hosp.lat === 'number' && typeof hosp.lng === 'number'
          ? estimateTravelMinutes(distanceKm)
          : hosp.etaMinutes;

      const sEta = scoreDistanceProximity(distanceKm);
      const totalIcu = hosp.totalBeds?.icu ?? 20;
      const totalTrauma = hosp.totalBeds?.trauma ?? 10;
      const relevantRatio = needTrauma
        ? hosp.availableBeds.trauma / Math.max(1, totalTrauma)
        : hosp.availableBeds.icu / Math.max(1, totalIcu);
      const sBeds = Math.min(100, Math.round(relevantRatio * 100));
      const sEr = Math.max(0, 100 - hosp.erLoadPercent);

      const caps = hosp.capabilities.join(' ').toLowerCase();
      let sSpecialty = 65;
      if (needTrauma && caps.includes('trauma')) sSpecialty = 100;
      else if (needMaternity && caps.includes('obstetric')) sSpecialty = 100;
      else if (intake.incidentCategory === 'cardiac_transport' && caps.includes('cardiac'))
        sSpecialty = 100;
      else if (intake.incidentCategory === 'respiratory_support' && caps.includes('respiratory'))
        sSpecialty = 100;

      const sStock = Math.min(
        100,
        Math.round(
          ((hosp.criticalInventory.oxygenCylinders / 50) * 0.5 +
            (hosp.criticalInventory.ventilatorsFree / 6) * 0.5) *
            100
        )
      );

      // Locality boost if user mentioned same city/zone
      const locLower = intake.locationAddress.toLowerCase();
      const zoneLower = hosp.zone.toLowerCase();
      const zoneBoost =
        locLower &&
        distanceKm <= 25 &&
        (zoneLower.includes(locLower) ||
          locLower
            .split(/[\s,]+/)
            .filter((t) => t.length >= 4)
            .some((t) => zoneLower.includes(t)))
          ? 8
          : 0;

      const saturated = hosp.erLoadPercent >= 100;
      const zeroBeds =
        (needIcu && hosp.availableBeds.icu === 0) ||
        (needTrauma && hosp.availableBeds.trauma === 0) ||
        (needMaternity && hosp.availableBeds.maternity === 0);

      const excludedReason = saturated
        ? 'ER at 100% saturation'
        : zeroBeds
        ? '0 required specialty beds open'
        : null;

      const raw =
        0.50 * sEta +
        0.18 * sBeds +
        0.14 * sEr +
        0.10 * sSpecialty +
        0.08 * sStock +
        zoneBoost;

      let matchScore = excludedReason
        ? Math.min(25, Math.round(raw * 0.35))
        : Math.max(10, Math.min(99, Math.round(raw)));
      if (distanceKm > 150) matchScore = Math.min(matchScore, 18);
      else if (distanceKm > 80) matchScore = Math.min(matchScore, 35);

      const reasons = [
        `${distanceKm.toFixed(1)} km (${etaMinutes}m ETA)`,
        `ER Load ${hosp.erLoadPercent}%`,
        `${hosp.availableBeds.icu} ICU · ${hosp.availableBeds.trauma} Trauma free`,
      ];
      if (excludedReason) reasons.unshift(`Excluded: ${excludedReason}`);

      return {
        ...hosp,
        distanceKm,
        etaMinutes,
        matchScore,
        excludedReason,
        scoreBreakdown: {
          eta: Math.round(sEta),
          beds: sBeds,
          erLoad: sEr,
          specialty: sSpecialty,
          stock: sStock,
        },
        matchReasons: reasons.slice(0, 3),
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore || a.distanceKm - b.distanceKm);

  const activeHospital =
    matchedHospitals.find((h) => h.id === selectedHospitalId) ??
    matchedHospitals.find((h) => !h.excludedReason) ??
    matchedHospitals[0] ??
    null;

  const missingFields: string[] = [];
  if (!intake.locationAddress) missingFields.push('Exact Pickup Location');
  if (intake.incidentCategory === 'unknown') missingFields.push('Incident Nature');
  if (intake.consciousnessStatus === 'unknown') missingFields.push('Alertness Check');
  if (intake.breathingStatus === 'unknown') missingFields.push('Breathing Check');
  if (!intake.callerPhone) missingFields.push('Callback Number');
  if (!intake.accessNotes) missingFields.push('Building / Gate Access');

  const totalFields = 6;
  const readinessPercent = Math.round(((totalFields - missingFields.length) / totalFields) * 100);

  const requiredResources =
    intake.equipmentNeeds.length > 0
      ? intake.equipmentNeeds
      : [
          recommendedTier === 'ALS' ? 'ALS Crew & Oxygen' : 'Standard Transport Crew',
          'ER Receiving Bay',
        ];

  const followUpChecklist: FollowUpStep[] = [
    {
      id: 'confirm-sos',
      label: 'Confirm SOS Dispatch & Unit Routing',
      detail: matchedAmbulance
        ? `Assign ${matchedAmbulance.unitId} (${matchedAmbulance.tier}) · ETA ${matchedAmbulance.etaMinutes} min`
        : 'Assign nearest available unit',
      status: completedStepIds.includes('confirm-sos') ? 'completed' : 'pending',
      actionLabel: 'Dispatch Unit',
    },
    {
      id: 'hold-bed',
      label: 'Pre-Reserve Receiving Hospital Bed',
      detail: activeHospital
        ? `${activeHospital.name} · ER Load ${activeHospital.erLoadPercent}% · ${activeHospital.availableBeds.icu} ICU open`
        : 'Select optimal regional facility',
      status: completedStepIds.includes('hold-bed') ? 'completed' : 'pending',
      actionLabel: 'Hold Bed',
    },
    {
      id: 'clear-access',
      label: 'Confirm Gate & Pathway Access',
      detail: intake.accessNotes
        ? `Access note logged: "${intake.accessNotes}"`
        : 'Ask caller for floor, gate code, or escort at entrance',
      status: completedStepIds.includes('clear-access') ? 'completed' : 'pending',
      actionLabel: 'Mark Ready',
    },
    {
      id: 'callback-verify',
      label: 'Keep Callback Line Open for Crew',
      detail: intake.callerPhone
        ? `Verified callback: ${intake.callerPhone}`
        : 'Collect caller phone number for paramedic arrival call',
      status: completedStepIds.includes('callback-verify') ? 'completed' : 'pending',
      actionLabel: 'Verified',
    },
  ];

  const handoffSummary = [
    `[${priorityLabel}]`,
    `Category: ${getCategoryLabel(intake.incidentCategory)}`,
    `Patients: ${intake.patientCount}`,
    `Location: ${intake.locationAddress || 'Pending'}`,
    `Alertness: ${intake.consciousnessStatus.replace('_', ' ')}`,
    `Breathing: ${intake.breathingStatus.replace('_', ' ')}`,
    `Recommended Unit: ${
      matchedAmbulance
        ? `${matchedAmbulance.unitId} (${matchedAmbulance.tier}, ${matchedAmbulance.etaMinutes}m)`
        : recommendedTier
    }`,
    `Target Facility: ${
      activeHospital ? `${activeHospital.name} (${activeHospital.erLoadPercent}% ER load)` : 'Pending'
    }`,
  ].join(' · ');

  // AI Final Decision Gate (keeps SOS dispatch & bed booking on hold initially & for minor issues)
  const hasCoreOperationalIntake =
    Boolean(intake.locationAddress) &&
    intake.incidentCategory !== 'unknown' &&
    intake.consciousnessStatus !== 'unknown' &&
    intake.breathingStatus !== 'unknown';

  const criticalTriggersPresent =
    intake.consciousnessStatus === 'unresponsive' ||
    intake.consciousnessStatus === 'drowsy_confused' ||
    intake.breathingStatus === 'severe_distress' ||
    intake.breathingStatus === 'labored_short' ||
    intake.patientCount > 1 ||
    intake.incidentCategory === 'cardiac_transport' ||
    intake.incidentCategory === 'neurological_protocol' ||
    intake.incidentCategory === 'maternal_transfer' ||
    intake.incidentCategory === 'interfacility_transfer' ||
    intake.incidentCategory === 'respiratory_support' ||
    intake.equipmentNeeds.some((e) =>
      ['ICU Bed', 'Ventilator', 'Trauma Bay', 'Blood Bank Access', 'Maternal/NICU', 'Oxygen Support'].includes(e)
    );

  let aiGateStatus: AiGateStatus = 'pending_intake';
  let aiDecisionTitle = 'Options On Hold · Awaiting AI Triage';
  let aiDecisionReason =
    intake.aiDecisionReason ||
    'SOS dispatch and hospital bed holds remain locked until Avni verifies location, incident severity, alertness, and breathing.';
  let allowSosDispatch = false;
  let allowBedHold = false;

  if (intake.aiSeverityVerdict === 'wellbeing_support') {
    aiGateStatus = 'pending_intake';
    aiDecisionTitle = 'Wellbeing Companion Mode · Beds Conserved';
    aiDecisionReason =
      intake.aiDecisionReason ||
      'Avni is in friendly mental wellbeing support mode. Emergency Bed Allotment stays quietly on hold until a serious medical crisis is reported.';
    allowSosDispatch = false;
    allowBedHold = false;
  } else if (intake.aiSeverityVerdict === 'minor_outpatient') {
    aiGateStatus = 'held_minor_issue';
    aiDecisionTitle = 'Bed Hold Locked · Crisis Capacity Conserved';
    aiDecisionReason =
      intake.aiDecisionReason ||
      'AI assessment classified this as a low-acuity issue. Even if marked urgent, inpatient crisis beds and emergency SOS units remain on hold—outpatient clinic care is advised.';
    allowSosDispatch = false;
    allowBedHold = false;
  } else if (
    intake.aiSeverityVerdict === 'critical_bed_required' &&
    ((Boolean(intake.locationAddress) && intake.incidentCategory !== 'unknown') ||
      intake.incidentCategory === 'mental_wellbeing')
  ) {
    aiGateStatus = 'approved_full_coordination';
    aiDecisionTitle = 'AI Verified · SOS & Bed Allotment Unlocked';
    aiDecisionReason =
      intake.aiDecisionReason ||
      'High-acuity emergency indicators verified. Emergency ambulance dispatch and receiving bed pre-reservation are open in Bed Allotment.';
    allowSosDispatch = true;
    allowBedHold = true;
  } else if (
    intake.aiSeverityVerdict === 'moderate_transport' &&
    Boolean(intake.locationAddress) &&
    intake.incidentCategory !== 'unknown'
  ) {
    aiGateStatus = 'approved_transport_only';
    aiDecisionTitle = 'AI Verified · Transport Only (Beds Held)';
    aiDecisionReason =
      intake.aiDecisionReason ||
      'Ambulance transport is unlocked, while scarce ICU/inpatient beds remain conserved unless receiving ER escalates.';
    allowSosDispatch = true;
    allowBedHold = false;
  } else if (hasCoreOperationalIntake) {
    if (criticalTriggersPresent) {
      aiGateStatus = 'approved_full_coordination';
      aiDecisionTitle = 'AI Verified · SOS & Bed Allotment Unlocked';
      aiDecisionReason =
        'Alertness, breathing, and emergency criteria verified. Ambulance dispatch and hospital bed hold are unlocked in Bed Allotment.';
      allowSosDispatch = true;
      allowBedHold = true;
    } else {
      aiGateStatus = 'approved_transport_only';
      aiDecisionTitle = 'AI Verified · Transport Only (Beds Held)';
      aiDecisionReason =
        'Urgent transport unlocked with normal alertness & breathing. Critical inpatient bed holds remain conserved.';
      allowSosDispatch = true;
      allowBedHold = false;
    }
  }

  return {
    priority,
    priorityLabel,
    aiGateStatus,
    aiDecisionTitle,
    aiDecisionReason,
    allowSosDispatch,
    allowBedHold,
    recommendedAmbulanceTier: recommendedTier,
    matchedAmbulance,
    matchedHospitals,
    selectedHospitalId: activeHospital?.id ?? null,
    requiredResources,
    missingFields,
    readinessPercent,
    followUpChecklist,
    handoffSummary,
    nonDiagnosticNotice: NON_DIAGNOSTIC_NOTICE,
    computedAt: new Date().toISOString(),
  };
}

export function generateNextCoordinatorTurn(
  intake: IntakeData,
  plan: ComputedCoordinationPlan,
  userMessage: string,
  language: SupportedLanguage = 'hinglish'
): string {
  const lower = userMessage.toLowerCase();
  const tpl = LOCALIZED_TEMPLATES[language];
  const isHindiScript = language === 'hi';
  const isEnglish = language === 'en';
  const namePrefix = intake.callerName ? `${intake.callerName} ji, ` : '';

  if (
    /\b(diagnose|what disease|what medicine|prescribe|pill|dosage|should i give|kaunsi dawai|kya bimari)\b/i.test(
      lower
    )
  ) {
    return tpl.nonDiagnosticReply;
  }

  // Self-harm / acute emotional crisis safety response
  if (
    /\b(suicide|suicidal|kill\s+myself|end\s+my\s+life|want\s+to\s+die|harm\s+myself|hurt\s+myself|self[\s-]harm|marna\s+chahta|marna\s+chahti|jeena\s+nahi|khud\s+ko\s+chot)\b/i.test(
      lower
    ) ||
    /(आत्महत्या|मरना चाहता|मरना चाहती|जीना नहीं)/.test(userMessage)
  ) {
    if (isEnglish) {
      return `I am so glad you reached out, and you do not have to carry this alone. Please call India's free 24x7 Tele-MANAS helpline at 14416 (or Kiran at 1800-599-0019) right now or sit with someone you trust. I have also unlocked the Bed Allotment tab if you need immediate in-person hospital support.`;
    }
    if (isHindiScript) {
      return `आपने मुझसे बात की, इसके लिए धन्यवाद—आप अकेले नहीं हैं। कृपया अभी भारत की 24x7 निःशुल्क Tele-MANAS हेल्पलाइन 14416 (या Kiran 1800-599-0019) पर कॉल करें या किसी करीबी के पास बैठें। ज़रूरत होने पर ऊपर "Bed Allotment" टैब भी खोल दिया गया है।`;
    }
    return `Aapne dil ki baat share ki, shukriya—aap bilkul akele nahi hain. Please abhi free 24x7 Tele-MANAS helpline 14416 (ya Kiran 1800-599-0019) par baat karein ya kisi bharosemand insaan ke paas baithein. Agar turant hospital sahayata chahiye toh upar "Bed Allotment" tab bhi open kar diya gaya hai.`;
  }

  // Friendly mental wellbeing mode (stay warm & supportive, never interrogate like an ambulance form)
  if (intake.aiSeverityVerdict === 'wellbeing_support' || intake.incidentCategory === 'mental_wellbeing') {
    const isSleepOrBurnout = /\b(sleep|neend|insomnia|tired|exhausted|burnout|burnt\s+out|work\s+pressure|exam|thak)\b/i.test(lower);
    const isLonelyOrSad = /\b(lonely|alone|akela|akeli|sad|udaas|udas|crying|rona|heavy|bhari|hopeless|low)\b/i.test(lower);

    if (isEnglish) {
      if (isSleepOrBurnout) {
        return intake.callerName
          ? `${intake.callerName}, it sounds like you have been carrying a lot on your shoulders lately, and poor sleep makes everything feel heavier. Let's take one slow 4-second breath in and a gentle 6-second breath out together—what has been draining your energy the most this week?`
          : `It sounds like you have been carrying a lot on your shoulders lately, and poor sleep makes everything feel heavier. Let's take one slow 4-second breath in and a gentle 6-second breath out together—what has been draining your energy the most this week?`;
      }
      if (isLonelyOrSad) {
        return `I hear how heavy things feel right now, and it is completely okay to feel this way. You do not need to rush or fix everything tonight—I am right here listening, and if you ever want a trained counsellor too, Tele-MANAS is free 24x7 on 14416. Would you like to tell me a little more about what happened?`;
      }
      return `Thank you for opening up to me. Feeling anxious or overwhelmed can be really exhausting, so let's slow things down one step at a time—take a gentle breath, drop your shoulders, and tell me what is weighing on your mind right now.`;
    }

    if (isHindiScript) {
      if (isSleepOrBurnout) {
        return `${namePrefix}लगता है आप काफी समय से बहुत दबाव झेल रहे हैं, और नींद पूरी न होने पर मन और भारी हो जाता है। आइए एक धीमी गहरी सांस लें—आप आराम से बताइए, इस समय सबसे ज़्यादा किस बात की थकान या चिंता सता रही है?`;
      }
      return `${namePrefix}आपकी भावनाएँ बिल्कुल स्वाभाविक हैं और आप अकेले नहीं हैं। मैं आराम से आपकी बात सुन रही हूँ—आप बिना जल्दबाज़ी के दिल खोल कर बता सकते हैं, और चाहें तो 24x7 निःशुल्क Tele-MANAS काउंसलर से 14416 पर भी बात कर सकते हैं।`;
    }

    if (isSleepOrBurnout) {
      return namePrefix
        ? `${namePrefix}lagta hai aap kaafi waqt se bahut pressure jhel rahe hain, aur neend poori na hone se sab aur bhari lagne lagta hai. Chaliye ek second ruk kar 4 second gehri saans andar lein aur 6 second dheere se chhodein—aap aaram se batayiye, abhi sabse zyada kis cheez ka stress chal raha hai?`
        : `Lagta hai aap kaafi waqt se bahut pressure jhel rahe hain, aur neend poori na hone se sab aur bhari lagne lagta hai. Chaliye ek second ruk kar 4 second gehri saans andar lein aur 6 second dheere se chhodein—aap aaram se batayiye, abhi sabse zyada kis cheez ka stress chal raha hai?`;
    }
    if (isLonelyOrSad) {
      return namePrefix
        ? `${namePrefix}main samajh sakti hoon ki mann bhari aur akela lagna kitna mushkil hota hai—aapko bilkul jaldi karne ki zaroorat nahi hai. Main yahin aaram se sun rahi hoon, aur agar kabhi professional counsellor se baat karni ho toh free 24x7 Tele-MANAS 14416 par available hai. Kya aap batana chahenge ki aaj kya hua?`
        : `Main samajh sakti hoon ki mann bhari aur akela lagna kitna mushkil hota hai—aapko bilkul jaldi karne ki zaroorat nahi hai. Main yahin aaram se sun rahi hoon, aur agar kabhi professional counsellor se baat karni ho toh free 24x7 Tele-MANAS 14416 par available hai. Kya aap batana chahenge ki aaj kya hua?`;
    }
    return namePrefix
      ? `${namePrefix}dil ki baat share karne ke liye shukriya. Jab anxiety ya stress zyada ho toh sabse pehle hum thoda ruk kar aaram se saans lete hain—main yahin hoon aapke saath, jo bhi mann mein hai khul kar batayiye.`
      : `Dil ki baat share karne ke liye shukriya. Jab anxiety ya stress zyada ho toh sabse pehle hum thoda ruk kar aaram se saans lete hain—main yahin hoon aapke saath, jo bhi mann mein hai khul kar batayiye.`;
  }

  // Friendly casual greetings / small talk when no medical emergency is active yet
  const isFriendlySmallTalk =
    intake.incidentCategory === 'unknown' &&
    !intake.locationAddress &&
    /\b(hi|hello|hey|namaste|namaskar|good\s+morning|good\s+evening|good\s+afternoon|how\s+are\s+you|kaise\s+ho|kaisi\s+ho|kya\s+haal|thanks|thank\s+you|shukriya|just\s+hi|bore|bored)\b/i.test(
      lower
    );

  if (isFriendlySmallTalk) {
    if (isEnglish) {
      return `Hi${intake.callerName ? ` ${intake.callerName}` : ''}! I am doing well, thank you for asking. I am right here as a friendly listener if you want to chat or unwind, and also ready anytime if you need nearby hospitals or emergency bed allotment. How is your day going?`;
    }
    if (isHindiScript) {
      return `नमस्ते${intake.callerName ? ` ${intake.callerName} जी` : ''}! मैं बिल्कुल ठीक हूँ, पूछने के लिए धन्यवाद। आप मुझसे आराम से मन की बात कर सकते हैं, और किसी मेडिकल ज़रूरत या नजदीकी अस्पताल की जानकारी के लिए भी मैं हमेशा तैयार हूँ। आपका दिन कैसा चल रहा है?`;
    }
    return `Namaste${intake.callerName ? ` ${intake.callerName} ji` : ''}! Main bilkul theek hoon, poochne ke liye shukriya. Aap mujhse aaram se baat kar sakte hain—chahe thoda relax karna ho, mann halka karna ho, ya kisi hospital aur emergency madad ki zaroorat ho. Aapka din kaisa ja raha hai?`;
  }

  if (plan.aiGateStatus === 'held_minor_issue') {
    return tpl.minorIssueHeld;
  }

  const prefix = intake.callerName ? tpl.prefixWithName(intake.callerName) : tpl.prefixWarm;

  if (!intake.locationAddress && intake.incidentCategory === 'unknown') {
    return tpl.askLocationAndIncident(prefix);
  }

  if (!intake.locationAddress) {
    return tpl.askLocation(prefix, getCategoryLabel(intake.incidentCategory));
  }

  if (intake.incidentCategory === 'unknown') {
    return tpl.askIncident(prefix, intake.locationAddress);
  }

  if (intake.consciousnessStatus === 'unknown' || intake.breathingStatus === 'unknown') {
    return tpl.askChecks(
      intake.locationAddress,
      intake.consciousnessStatus === 'unknown',
      intake.breathingStatus === 'unknown'
    );
  }

  const topHosp =
    plan.matchedHospitals.find((h) => h.id === plan.selectedHospitalId) ??
    plan.matchedHospitals[0];
  const unit = plan.matchedAmbulance;

  if (!intake.callerPhone) {
    return tpl.askPhone(
      plan.priorityLabel,
      unit?.unitId ?? 'ALS Unit',
      unit?.etaMinutes ?? 6,
      topHosp?.name ?? 'Sir Ganga Ram Hospital',
      topHosp?.erLoadPercent ?? 60
    );
  }

  if (!intake.accessNotes) {
    return tpl.askAccess(intake.callerPhone, intake.locationAddress);
  }

  return tpl.followupReady(
    unit?.unitId ?? 'ALS Unit',
    unit?.etaMinutes ?? 6,
    intake.locationAddress,
    topHosp?.name ?? 'Sir Ganga Ram Hospital',
    topHosp?.availableBeds.icu ?? 4,
    topHosp?.erLoadPercent ?? 60,
    intake.callerPhone
  );
}
