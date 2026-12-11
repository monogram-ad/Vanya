export type SupportedLanguage =
  | 'hinglish'
  | 'hi'
  | 'ta'
  | 'te'
  | 'bn'
  | 'mr'
  | 'kn'
  | 'ml'
  | 'en';

export interface LanguageConfig {
  code: SupportedLanguage;
  label: string;
  nativeLabel: string;
  speechLang: string;
  captionNote: string;
}

export type CallerRole =
  | 'patient'
  | 'family_bystander'
  | 'hospital_staff'
  | 'admin_dispatcher';

export type IncidentCategory =
  | 'respiratory_support'
  | 'cardiac_transport'
  | 'trauma_injury'
  | 'maternal_transfer'
  | 'neurological_protocol'
  | 'interfacility_transfer'
  | 'mental_wellbeing'
  | 'general_urgent';

export type DispatchPriority =
  | 'P1_IMMEDIATE_ALS'
  | 'P2_URGENT_ALS_BLS'
  | 'P3_COORDINATED_TRANSFER';

export type AvatarState =
  | 'idle'
  | 'listening'
  | 'computing'
  | 'speaking'
  | 'awaiting_followup';

export type ConsciousnessStatus = 'unknown' | 'awake_responsive' | 'drowsy_confused' | 'unresponsive';
export type BreathingStatus = 'unknown' | 'normal' | 'labored_short' | 'severe_distress';

export type AiGateStatus =
  | 'pending_intake'
  | 'held_minor_issue'
  | 'approved_transport_only'
  | 'approved_full_coordination';

export interface IntakeData {
  callerName: string;
  callerPhone: string;
  callerRole: CallerRole;
  locationAddress: string;
  accessNotes: string;
  incidentCategory: IncidentCategory | 'unknown';
  incidentSummary: string;
  consciousnessStatus: ConsciousnessStatus;
  breathingStatus: BreathingStatus;
  patientCount: number;
  equipmentNeeds: string[];
  transferOriginHospital?: string;
  aiSeverityVerdict?:
    | 'pending'
    | 'wellbeing_support'
    | 'minor_outpatient'
    | 'moderate_transport'
    | 'critical_bed_required';
  aiDecisionReason?: string;
}

export interface HospitalBedCapacity {
  icu: number;
  trauma: number;
  general: number;
  maternity: number;
  pediatric: number;
}

export interface HospitalInventory {
  oxygenCylinders: number;
  ventilatorsFree: number;
  bloodUnitsAvailable: number;
  bloodUnitsByGroup?: Record<string, number>;
}

export interface HospitalFacility {
  id: string;
  name: string;
  zone: string;
  lat?: number;
  lng?: number;
  distanceKm: number;
  etaMinutes: number;
  erLoad?: number;
  erCapacity?: number;
  erLoadPercent: number;
  availableBeds: HospitalBedCapacity;
  totalBeds?: HospitalBedCapacity;
  criticalInventory: HospitalInventory;
  capabilities: string[];
  updatedAt?: string;
}

export interface HospitalMatch extends HospitalFacility {
  matchScore: number;
  excludedReason?: string | null;
  scoreBreakdown?: {
    eta: number;
    beds: number;
    erLoad: number;
    specialty: number;
    stock: number;
  };
  matchReasons: string[];
}

export interface AmbulanceUnit {
  unitId: string;
  tier: 'ALS' | 'BLS' | 'ICU_MOBILE' | 'MATERNAL_NEONATAL';
  zone: string;
  lat?: number;
  lng?: number;
  distanceKm: number;
  etaMinutes: number;
  status: 'available' | 'staging' | 'dispatched' | 'en_route_hospital' | 'at_hospital';
  assignedSosId?: string | null;
  targetHospitalId?: string | null;
  equipmentOnboard: string[];
}

export interface FollowUpStep {
  id: string;
  label: string;
  detail: string;
  status: 'pending' | 'completed';
  actionLabel: string;
}

export interface ComputedCoordinationPlan {
  priority: DispatchPriority;
  priorityLabel: string;
  aiGateStatus: AiGateStatus;
  aiDecisionTitle: string;
  aiDecisionReason: string;
  allowSosDispatch: boolean;
  allowBedHold: boolean;
  recommendedAmbulanceTier: AmbulanceUnit['tier'];
  matchedAmbulance: AmbulanceUnit | null;
  matchedHospitals: HospitalMatch[];
  selectedHospitalId: string | null;
  requiredResources: string[];
  missingFields: string[];
  readinessPercent: number;
  followUpChecklist: FollowUpStep[];
  handoffSummary: string;
  nonDiagnosticNotice: string;
  computedAt: string;
}

export interface ConversationMessage {
  id: string;
  sender: 'avatar' | 'user';
  text: string;
  timestamp: string;
  language?: SupportedLanguage;
  extractedTags?: string[];
}

export interface AntigravityBridgePayload {
  eventType:
    | 'INTAKE_UPDATED'
    | 'SOS_DISPATCH_CONFIRMED'
    | 'BED_HOLD_REQUESTED'
    | 'FOLLOWUP_COMPLETED';
  sessionId: string;
  language: SupportedLanguage;
  intake: IntakeData;
  coordinationPlan: ComputedCoordinationPlan;
  transcript: ConversationMessage[];
}

export interface SosRequestRecord {
  id: string;
  session_id: string;
  caller_name: string;
  caller_phone: string;
  caller_role: string;
  location_address: string;
  access_notes: string;
  lat: number;
  lng: number;
  incident_category: string;
  priority: DispatchPriority;
  consciousness_status: string;
  breathing_status: string;
  patient_count: number;
  equipmentNeeds: string[];
  assigned_unit_id: string | null;
  target_hospital_id: string | null;
  bed_request_status: 'none' | 'pending' | 'approved' | 'allocated' | 'declined';
  bed_type_requested: string;
  status: 'intake' | 'dispatched' | 'en_route' | 'admitted' | 'cancelled';
  ai_rationale: string;
  created_at: string;
  updated_at: string;
}

export interface TransferRecord {
  id: string;
  patient_ref: string;
  from_hospital_id: string;
  to_hospital_id: string;
  bed_type: string;
  urgency: string;
  authorised_by: string;
  notes: string;
  status: string;
  created_at: string;
}

export interface SupplyTransferRecord {
  id: string;
  from_hospital_id: string;
  to_hospital_id: string;
  item_name: string;
  quantity: number;
  status: string;
  created_at: string;
}

export interface AuditEventRecord {
  id: number;
  event_type: string;
  actor: string;
  message: string;
  created_at: string;
}

export interface SocialWorkerDirectoryEntry {
  id: string;
  fullName: string;
  phone: string;
  address: string;
  volunteerNote: string;
  verifiedByHospitalName: string;
  verifiedAt: string;
}

export interface SocialWorkerApplication {
  id: string;
  fullName: string;
  phone: string;
  address: string;
  volunteerNote: string;
  socialStatus: 'pending' | 'verified' | 'rejected';
  verifiedByHospitalId: string | null;
  verifiedByHospitalName: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface CitizenUser {
  id: string;
  fullName: string;
  phone: string;
  address: string;
  accountType: 'standard' | 'social_worker';
  socialStatus: 'none' | 'pending' | 'verified' | 'rejected';
  volunteerNote: string;
  createdAt: string;
}

export interface TokenQuotaInfo {
  maxTokens: number;
  tokensUsed: number;
  tokensRemaining: number;
  windowHours: number;
  nextResetAt: string | null;
}

export interface RegionalSnapshot {
  hospitals: HospitalFacility[];
  ambulances: AmbulanceUnit[];
  sosRequests: SosRequestRecord[];
  transfers: TransferRecord[];
  supplyTransfers: SupplyTransferRecord[];
  auditEvents: AuditEventRecord[];
  verifiedSocialWorkers: SocialWorkerDirectoryEntry[];
  geminiConfigured: boolean;
  timestamp: string;
}

export interface HospitalStaffSession {
  id: string;
  hospitalId: string;
  hospitalName: string;
  username: string;
  displayName: string;
  role: string;
}
