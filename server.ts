import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { analyzeIntakeWithGemini, synthesizeSoftFemaleVoice } from './server/ai.ts';
import {
  db,
  ensureSeeded,
  hashPassword,
  logAuditEvent,
  normalizePhone,
  resetToBaseline,
  verifyPassword,
} from './server/db.ts';
import {
  type DbAmbulanceRow,
  type DbHospitalRow,
  geocodeDelhiLocation,
  matchHospitalsAndAmbulance,
  serializeAmbulance,
  serializeHospital,
} from './server/matching.ts';

ensureSeeded();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.createHash('sha256').update('vanya-vision-secret-2026').digest('hex');

app.use(express.json({ limit: '1mb' }));

// Signed token helpers for /hospitals staff authentication
interface StaffTokenPayload {
  staffId: string;
  hospitalId: string;
  username: string;
  displayName: string;
  exp: number;
}

function signStaffToken(payload: StaffTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyStaffToken(token: string | undefined): StaffTokenPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as StaffTokenPayload;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function getCookieAttrs(req: Request, maxAgeSeconds: number): string {
  const proto = req.headers['x-forwarded-proto'];
  const isHttps = req.secure || (typeof proto === 'string' && proto.includes('https'));
  return isHttps
    ? `HttpOnly; Path=/; SameSite=None; Secure; Max-Age=${maxAgeSeconds}`
    : `HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function getAuthenticatedStaff(req: Request): StaffTokenPayload | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const t = verifyStaffToken(authHeader.slice(7).trim());
    if (t) return t;
  }
  const cookies = parseCookies(req.headers.cookie);
  return verifyStaffToken(cookies['resq_hospital_session']);
}

// Signed token helpers for patient / citizen / social worker authentication
interface CitizenTokenPayload {
  userId: string;
  phone: string;
  exp: number;
}

interface DbCitizenRow {
  id: string;
  full_name: string;
  phone: string;
  phone_normalized: string;
  address: string;
  password_hash: string;
  account_type: 'standard' | 'social_worker';
  social_status: 'none' | 'pending' | 'verified' | 'rejected';
  volunteer_note: string;
  verified_by_hospital_id: string | null;
  verified_at: string | null;
  created_at: string;
}

function signCitizenToken(payload: CitizenTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyCitizenToken(token: string | undefined): CitizenTokenPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as CitizenTokenPayload;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getAuthenticatedCitizen(req: Request): DbCitizenRow | null {
  const cookies = parseCookies(req.headers.cookie);
  const payload = verifyCitizenToken(cookies['vanya_citizen_session']);
  if (!payload) return null;
  const row = db.prepare(`SELECT * FROM citizen_users WHERE id = ?`).get(payload.userId) as
    | DbCitizenRow
    | undefined;
  return row ?? null;
}

function serializeCitizenUser(row: DbCitizenRow) {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    address: row.address,
    accountType: row.account_type,
    socialStatus: row.social_status,
    volunteerNote: row.volunteer_note,
    createdAt: row.created_at,
  };
}

function getCitizenTokenQuota(user: DbCitizenRow) {
  const windowHours = 4;
  const windowMs = windowHours * 60 * 60 * 1000;
  const cutoffIso = new Date(Date.now() - windowMs).toISOString();

  const rows = db
    .prepare(
      `SELECT created_at FROM request_tokens WHERE user_id = ? AND created_at >= ? ORDER BY created_at ASC`
    )
    .all(user.id, cutoffIso) as Array<{ created_at: string }>;

  const isVerifiedSocialWorker =
    user.account_type === 'social_worker' && user.social_status === 'verified';
  const maxTokens = isVerifiedSocialWorker ? 30 : 3;
  const tokensUsed = rows.length;
  const tokensRemaining = Math.max(0, maxTokens - tokensUsed);
  const nextResetAt =
    rows.length > 0 ? new Date(new Date(rows[0].created_at).getTime() + windowMs).toISOString() : null;

  return {
    maxTokens,
    tokensUsed,
    tokensRemaining,
    windowHours,
    nextResetAt,
  };
}

function getVerifiedSocialWorkersDirectory() {
  return db
    .prepare(
      `SELECT c.id, c.full_name, c.phone, c.address, c.volunteer_note, c.verified_at,
              COALESCE(h.name, 'Regional Hospital Desk') as hospital_name
       FROM citizen_users c
       LEFT JOIN hospitals h ON h.id = c.verified_by_hospital_id
       WHERE c.account_type = 'social_worker' AND c.social_status = 'verified'
       ORDER BY c.verified_at DESC, c.full_name ASC`
    )
    .all()
    .map((r: unknown) => {
      const row = r as {
        id: string;
        full_name: string;
        phone: string;
        address: string;
        volunteer_note: string;
        verified_at: string | null;
        hospital_name: string;
      };
      return {
        id: row.id,
        fullName: row.full_name,
        phone: row.phone,
        address: row.address,
        volunteerNote: row.volunteer_note,
        verifiedByHospitalName: row.hospital_name,
        verifiedAt: row.verified_at || '',
      };
    });
}

// Build full regional snapshot
function getSnapshot() {
  const hospitals = (db.prepare(`SELECT * FROM hospitals ORDER BY name ASC`).all() as DbHospitalRow[]).map(
    (h) => serializeHospital(h)
  );
  const ambulances = (db.prepare(`SELECT * FROM ambulances ORDER BY unit_id ASC`).all() as DbAmbulanceRow[]).map(
    (a) => serializeAmbulance(a)
  );
  const sosRequests = db
    .prepare(`SELECT * FROM sos_requests ORDER BY created_at DESC LIMIT 40`)
    .all()
    .map((row: unknown) => {
      const r = row as Record<string, unknown>;
      return {
        ...r,
        equipmentNeeds: JSON.parse((r.equipment_needs_json as string) || '[]'),
      };
    });
  const transfers = db
    .prepare(`SELECT * FROM transfers ORDER BY created_at DESC LIMIT 30`)
    .all();
  const supplyTransfers = db
    .prepare(`SELECT * FROM supply_transfers ORDER BY created_at DESC LIMIT 30`)
    .all();
  const auditEvents = db
    .prepare(`SELECT * FROM audit_events ORDER BY id DESC LIMIT 30`)
    .all();
  const verifiedSocialWorkers = getVerifiedSocialWorkersDirectory();

  return {
    hospitals,
    ambulances,
    sosRequests,
    transfers,
    supplyTransfers,
    auditEvents,
    verifiedSocialWorkers,
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ),
    timestamp: new Date().toISOString(),
  };
}

// SSE client registry
const sseClients = new Set<Response>();

function broadcastState(eventName = 'state_sync') {
  const payload = JSON.stringify(getSnapshot());
  for (const res of sseClients) {
    res.write(`event: ${eventName}\ndata: ${payload}\n\n`);
  }
}

// Periodic ambulance simulation tick (advances dispatched units toward target)
setInterval(() => {
  const activeAmbs = db
    .prepare(`SELECT * FROM ambulances WHERE status IN ('dispatched', 'en_route_hospital')`)
    .all() as DbAmbulanceRow[];

  if (activeAmbs.length === 0) return;

  let changed = false;
  for (const amb of activeAmbs) {
    if (amb.eta_minutes > 1) {
      const nextEta = amb.eta_minutes - 1;
      const hosp = amb.target_hospital_id
        ? (db.prepare(`SELECT lat, lng FROM hospitals WHERE id = ?`).get(amb.target_hospital_id) as
            | { lat: number; lng: number }
            | undefined)
        : undefined;

      const targetLat = hosp ? hosp.lat : amb.lat;
      const targetLng = hosp ? hosp.lng : amb.lng;
      const nextLat = amb.lat + (targetLat - amb.lat) * 0.18;
      const nextLng = amb.lng + (targetLng - amb.lng) * 0.18;

      db.prepare(
        `UPDATE ambulances SET eta_minutes = ?, lat = ?, lng = ? WHERE unit_id = ?`
      ).run(nextEta, nextLat, nextLng, amb.unit_id);
      changed = true;
    } else if (amb.status === 'dispatched') {
      db.prepare(
        `UPDATE ambulances SET status = 'en_route_hospital', eta_minutes = 6 WHERE unit_id = ?`
      ).run(amb.unit_id);
      if (amb.assigned_sos_id) {
        db.prepare(`UPDATE sos_requests SET status = 'en_route', updated_at = ? WHERE id = ?`).run(
          new Date().toISOString(),
          amb.assigned_sos_id
        );
      }
      changed = true;
    }
  }

  if (changed) {
    broadcastState();
  }
}, 5000);

// ---- API ROUTES ----

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'Vanya Care API', timestamp: new Date().toISOString() });
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  sseClients.add(res);
  res.write(`event: state_sync\ndata: ${JSON.stringify(getSnapshot())}\n\n`);

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

app.get('/api/state', (_req, res) => {
  res.json(getSnapshot());
});

// ---- PATIENT / CITIZEN AUTH & 4-HOUR TOKEN QUOTA ----

app.post('/api/auth/register', (req, res) => {
  const { fullName, phone, address, password, joinAsSocialWorker, volunteerNote } = req.body as {
    fullName?: string;
    phone?: string;
    address?: string;
    password?: string;
    joinAsSocialWorker?: boolean;
    volunteerNote?: string;
  };

  const cleanName = fullName?.trim() || '';
  const cleanPhone = phone?.trim() || '';
  const phoneNorm = normalizePhone(cleanPhone);
  const cleanAddress = address?.trim() || '';
  const cleanPassword = password || '';

  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (phoneNorm.length < 10) {
    res.status(400).json({ error: 'Please enter a valid 10-digit phone number.' });
    return;
  }
  if (cleanAddress.length < 3) {
    res.status(400).json({ error: 'Please enter your address or locality.' });
    return;
  }
  if (cleanPassword.length < 4) {
    res.status(400).json({ error: 'Password must be at least 4 characters long.' });
    return;
  }

  const existing = db
    .prepare(`SELECT id FROM citizen_users WHERE phone_normalized = ?`)
    .get(phoneNorm) as { id: string } | undefined;
  if (existing) {
    res.status(409).json({ error: 'An account with this phone number already exists. Please sign in.' });
    return;
  }

  const now = new Date().toISOString();
  const id = `cit-${crypto.randomBytes(5).toString('hex')}`;
  const isSocialApplicant = Boolean(joinAsSocialWorker);
  const accountType = isSocialApplicant ? 'social_worker' : 'standard';
  const socialStatus = isSocialApplicant ? 'pending' : 'none';
  const passHash = hashPassword(cleanPassword);

  db.prepare(`
    INSERT INTO citizen_users (
      id, full_name, phone, phone_normalized, address, password_hash,
      account_type, social_status, volunteer_note, verified_by_hospital_id, verified_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)
  `).run(
    id,
    cleanName,
    cleanPhone,
    phoneNorm,
    cleanAddress,
    passHash,
    accountType,
    socialStatus,
    volunteerNote?.trim() || '',
    now
  );

  const created = db.prepare(`SELECT * FROM citizen_users WHERE id = ?`).get(id) as DbCitizenRow;
  const token = signCitizenToken({
    userId: created.id,
    phone: created.phone_normalized,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  });

  res.setHeader(
    'Set-Cookie',
    `vanya_citizen_session=${encodeURIComponent(token)}; ${getCookieAttrs(req, 604800)}`
  );

  if (isSocialApplicant) {
    logAuditEvent(
      'SOCIAL_WORKER_APPLIED',
      cleanName,
      `${cleanName} (${cleanPhone}) applied as Social Service Person · awaiting hospital staff verification (3 tokens/4h active).`
    );
  } else {
    logAuditEvent(
      'PATIENT_REGISTERED',
      cleanName,
      `${cleanName} registered as standard user (3 tokens / 4 hours).`
    );
  }

  broadcastState();

  res.json({
    user: serializeCitizenUser(created),
    tokenQuota: getCitizenTokenQuota(created),
    verifiedSocialWorkers: getVerifiedSocialWorkersDirectory(),
  });
});

app.post('/api/auth/login', (req, res) => {
  const { phone, password } = req.body as { phone?: string; password?: string };
  if (!phone || !password) {
    res.status(400).json({ error: 'Phone number and password are required.' });
    return;
  }

  const phoneNorm = normalizePhone(phone);
  const user = db
    .prepare(`SELECT * FROM citizen_users WHERE phone_normalized = ?`)
    .get(phoneNorm) as DbCitizenRow | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid phone number or password.' });
    return;
  }

  const token = signCitizenToken({
    userId: user.id,
    phone: user.phone_normalized,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  });

  res.setHeader(
    'Set-Cookie',
    `vanya_citizen_session=${encodeURIComponent(token)}; ${getCookieAttrs(req, 604800)}`
  );

  res.json({
    user: serializeCitizenUser(user),
    tokenQuota: getCitizenTokenQuota(user),
    verifiedSocialWorkers: getVerifiedSocialWorkersDirectory(),
  });
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader(
    'Set-Cookie',
    `vanya_citizen_session=; ${getCookieAttrs(req, 0)}`
  );
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthenticatedCitizen(req);
  if (!user) {
    res.json({
      authenticated: false,
      user: null,
      tokenQuota: null,
      verifiedSocialWorkers: [],
    });
    return;
  }
  res.json({
    authenticated: true,
    user: serializeCitizenUser(user),
    tokenQuota: getCitizenTokenQuota(user),
    verifiedSocialWorkers: getVerifiedSocialWorkersDirectory(),
  });
});

// Server-side Gemini AI intake analysis + live SQLite matching
app.post('/api/intake/analyze', async (req, res) => {
  const { utterance, language, currentIntake } = req.body as {
    utterance?: string;
    language?: string;
    currentIntake?: Record<string, unknown>;
  };

  if (!utterance || typeof utterance !== 'string') {
    res.status(400).json({ error: 'utterance is required' });
    return;
  }

  const loc = String(currentIntake?.locationAddress || utterance);
  const preMatch = matchHospitalsAndAmbulance({
    locationAddress: loc,
    incidentCategory: String(currentIntake?.incidentCategory || 'unknown'),
    priority: 'P1_IMMEDIATE_ALS',
    equipmentNeeds: Array.isArray(currentIntake?.equipmentNeeds)
      ? (currentIntake?.equipmentNeeds as string[])
      : [],
  });

  const top = preMatch.matchedHospitals[0];
  const matchedSummary = top
    ? `Nearest unit ${preMatch.matchedAmbulance?.unitId} (${preMatch.matchedAmbulance?.etaMinutes}m), top hospital ${top.name} (${top.erLoadPercent}% ER load, ${top.availableBeds.icu} ICU open)`
    : '';

  const aiPatch = await analyzeIntakeWithGemini({
    utterance,
    language: language || 'hinglish',
    currentIntake: currentIntake || {},
    matchedSummary,
  });

  res.json({ aiPatch });
});

// Server-side Gemini soft feminine voice TTS
app.post('/api/tts', async (req, res) => {
  const { text, language } = req.body as { text?: string; language?: string };
  if (!text || typeof text !== 'string') {
    res.status(400).json({ error: 'text is required' });
    return;
  }

  const audio = await synthesizeSoftFemaleVoice({
    text: text.slice(0, 600),
    language: language || 'hinglish',
  });

  if (!audio) {
    res.json({ fallback: true });
    return;
  }

  res.json({ fallback: false, ...audio });
});

// Compute AI resource match on demand
app.post('/api/match', (req, res) => {
  const { locationAddress, incidentCategory, priority, equipmentNeeds } = req.body as {
    locationAddress?: string;
    incidentCategory?: string;
    priority?: string;
    equipmentNeeds?: string[];
  };

  const match = matchHospitalsAndAmbulance({
    locationAddress: locationAddress || 'Karol Bagh, New Delhi',
    incidentCategory: incidentCategory || 'general_urgent',
    priority: priority || 'P2_URGENT_ALS_BLS',
    equipmentNeeds: Array.isArray(equipmentNeeds) ? equipmentNeeds : [],
  });

  res.json(match);
});

// Create / update SOS request & send bed request to target hospital in real time
app.post('/api/sos', (req, res) => {
  const citizen = getAuthenticatedCitizen(req);
  if (!citizen) {
    res.status(401).json({
      error: 'Please sign in or register on Vanya before dispatching an SOS or bed hold request.',
    });
    return;
  }

  const body = req.body as {
    sessionId?: string;
    callerName?: string;
    callerPhone?: string;
    callerRole?: string;
    locationAddress?: string;
    accessNotes?: string;
    incidentCategory?: string;
    priority?: string;
    consciousnessStatus?: string;
    breathingStatus?: string;
    patientCount?: number;
    equipmentNeeds?: string[];
    assignedUnitId?: string;
    targetHospitalId?: string;
    bedRequestStatus?: string;
    bedTypeRequested?: string;
    status?: string;
    aiRationale?: string;
    aiGateStatus?: string;
  };

  if (body.aiGateStatus === 'held_minor_issue' || body.aiGateStatus === 'pending_intake') {
    res.status(403).json({
      error: 'Bed hold and SOS dispatch are held by AI triage gate for minor or incomplete intake.',
    });
    return;
  }

  const sessionKey = body.sessionId || `SES-${Date.now()}`;
  const existingTokenForSession = db
    .prepare(`SELECT id FROM request_tokens WHERE user_id = ? AND session_id = ?`)
    .get(citizen.id, sessionKey) as { id: number } | undefined;

  const currentQuota = getCitizenTokenQuota(citizen);
  if (!existingTokenForSession && currentQuota.tokensRemaining <= 0) {
    const isPendingWorker =
      citizen.account_type === 'social_worker' && citizen.social_status !== 'verified';
    res.status(429).json({
      error: isPendingWorker
        ? `4-hour limit reached (${currentQuota.maxTokens} requests/4h). Your Social Service application is awaiting hospital staff verification to unlock 30 tokens/4h.`
        : `4-hour request limit reached (${currentQuota.tokensUsed}/${currentQuota.maxTokens} tokens used).`,
      tokenQuota: currentQuota,
    });
    return;
  }

  if (body.bedRequestStatus === 'pending' && body.aiGateStatus === 'approved_transport_only') {
    body.bedRequestStatus = 'none';
  }

  const now = new Date().toISOString();
  const id = `SOS-${Math.floor(1050 + Math.random() * 8900)}`;
  const locationAddress = body.locationAddress?.trim() || citizen.address || 'Central Delhi Pickup';
  const coords = geocodeDelhiLocation(locationAddress);
  const bedType = body.bedTypeRequested || (body.equipmentNeeds?.includes('Trauma Bay') ? 'trauma' : 'icu');

  db.prepare(`
    INSERT INTO sos_requests (
      id, session_id, user_id, caller_name, caller_phone, caller_role,
      location_address, access_notes, lat, lng,
      incident_category, priority, consciousness_status, breathing_status,
      patient_count, equipment_needs_json, assigned_unit_id, target_hospital_id,
      bed_request_status, bed_type_requested, status, ai_rationale, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    sessionKey,
    citizen.id,
    body.callerName || citizen.full_name,
    body.callerPhone || citizen.phone,
    body.callerRole || 'family_bystander',
    locationAddress,
    body.accessNotes || '',
    coords.lat,
    coords.lng,
    body.incidentCategory || 'general_urgent',
    body.priority || 'P2_URGENT_ALS_BLS',
    body.consciousnessStatus || 'unknown',
    body.breathingStatus || 'unknown',
    body.patientCount || 1,
    JSON.stringify(body.equipmentNeeds || []),
    body.assignedUnitId || null,
    body.targetHospitalId || null,
    body.bedRequestStatus || 'pending',
    bedType,
    body.status || 'dispatched',
    body.aiRationale || '',
    now,
    now
  );

  if (!existingTokenForSession) {
    db.prepare(
      `INSERT OR IGNORE INTO request_tokens (user_id, session_id, sos_id, created_at) VALUES (?, ?, ?, ?)`
    ).run(citizen.id, sessionKey, id, now);
  }

  if (body.assignedUnitId) {
    db.prepare(
      `UPDATE ambulances SET status = 'dispatched', assigned_sos_id = ?, target_hospital_id = ?, eta_minutes = 6 WHERE unit_id = ?`
    ).run(id, body.targetHospitalId || null, body.assignedUnitId);
  }

  logAuditEvent(
    'SOS_CREATED',
    citizen.full_name,
    `SOS ${id} dispatched (${body.assignedUnitId || 'Pending unit'}) to ${locationAddress} · Hospital bed request sent.`
  );

  broadcastState();
  res.json({ ok: true, id, tokenQuota: getCitizenTokenQuota(citizen) });
});

app.post('/api/sos/:id/dispatch', (req, res) => {
  const { id } = req.params;
  const { unitId, hospitalId, bedType } = req.body as {
    unitId?: string;
    hospitalId?: string;
    bedType?: string;
  };
  const now = new Date().toISOString();

  const existing = db.prepare(`SELECT * FROM sos_requests WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'SOS request not found' });
    return;
  }

  db.prepare(`
    UPDATE sos_requests
    SET assigned_unit_id = COALESCE(?, assigned_unit_id),
        target_hospital_id = COALESCE(?, target_hospital_id),
        bed_type_requested = COALESCE(?, bed_type_requested),
        bed_request_status = 'pending',
        status = 'dispatched',
        updated_at = ?
    WHERE id = ?
  `).run(unitId || null, hospitalId || null, bedType || null, now, id);

  if (unitId) {
    db.prepare(
      `UPDATE ambulances SET status = 'dispatched', assigned_sos_id = ?, target_hospital_id = ?, eta_minutes = 5 WHERE unit_id = ?`
    ).run(id, hospitalId || null, unitId);
  }

  logAuditEvent('DISPATCH_APPROVED', 'Command Center', `Approved dispatch for ${id} (${unitId || 'unit'}).`);
  broadcastState();
  res.json({ ok: true });
});

// ---- HOSPITAL PORTAL AUTH & REAL-TIME BED MANAGEMENT (/hospitals) ----

app.get('/api/hospitals/directory', (_req, res) => {
  const list = db
    .prepare(
      `SELECT hs.username, hs.display_name, h.id as hospital_id, h.name as hospital_name, h.zone
       FROM hospital_staff hs JOIN hospitals h ON h.id = hs.hospital_id
       ORDER BY h.name ASC`
    )
    .all();
  res.json({ accounts: list });
});

app.post('/api/hospitals/login', (req, res) => {
  const { username, password } = req.body as { username?: string; password?: string };
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const staff = db
    .prepare(
      `SELECT hs.*, h.name as hospital_name
       FROM hospital_staff hs
       JOIN hospitals h ON h.id = hs.hospital_id
       WHERE lower(hs.username) = lower(?)`
    )
    .get(username.trim()) as
    | {
        id: string;
        hospital_id: string;
        username: string;
        password_hash: string;
        display_name: string;
        role: string;
        hospital_name: string;
      }
    | undefined;

  if (!staff || !verifyPassword(password, staff.password_hash)) {
    res.status(401).json({ error: 'Invalid hospital staff credentials.' });
    return;
  }

  const token = signStaffToken({
    staffId: staff.id,
    hospitalId: staff.hospital_id,
    username: staff.username,
    displayName: staff.display_name,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  });

  res.setHeader(
    'Set-Cookie',
    `resq_hospital_session=${encodeURIComponent(token)}; ${getCookieAttrs(req, 43200)}`
  );

  logAuditEvent('HOSPITAL_LOGIN', staff.display_name, `Signed in to ${staff.hospital_name} portal.`);

  res.json({
    token,
    staff: {
      id: staff.id,
      hospitalId: staff.hospital_id,
      hospitalName: staff.hospital_name,
      username: staff.username,
      displayName: staff.display_name,
      role: staff.role,
    },
  });
});

app.post('/api/hospitals/logout', (req, res) => {
  res.setHeader(
    'Set-Cookie',
    `resq_hospital_session=; ${getCookieAttrs(req, 0)}`
  );
  res.json({ ok: true });
});

app.get('/api/hospitals/me', (req, res) => {
  const session = getAuthenticatedStaff(req);
  if (!session) {
    res.status(401).json({ authenticated: false });
    return;
  }
  const hosp = db.prepare(`SELECT * FROM hospitals WHERE id = ?`).get(session.hospitalId) as
    | DbHospitalRow
    | undefined;
  res.json({
    authenticated: true,
    staff: session,
    hospital: hosp ? serializeHospital(hosp) : null,
  });
});

app.patch('/api/hospitals/:id/capacity', (req, res) => {
  const session = getAuthenticatedStaff(req);
  const { id } = req.params;

  if (!session || session.hospitalId !== id) {
    res.status(403).json({ error: 'Unauthorized: sign in with this hospital staff account.' });
    return;
  }

  const body = req.body as {
    icuFree?: number;
    traumaFree?: number;
    generalFree?: number;
    maternityFree?: number;
    pediatricFree?: number;
    erLoad?: number;
    oxygenCylinders?: number;
    ventilatorsFree?: number;
    bloodUnitsByGroup?: Record<string, number>;
  };

  const current = db.prepare(`SELECT * FROM hospitals WHERE id = ?`).get(id) as
    | DbHospitalRow
    | undefined;
  if (!current) {
    res.status(404).json({ error: 'Hospital not found' });
    return;
  }

  const now = new Date().toISOString();
  const nextIcu = Math.max(0, Math.min(current.icu_total, body.icuFree ?? current.icu_free));
  const nextTrauma = Math.max(0, Math.min(current.trauma_total, body.traumaFree ?? current.trauma_free));
  const nextGeneral = Math.max(0, Math.min(current.general_total, body.generalFree ?? current.general_free));
  const nextMat = Math.max(0, Math.min(current.maternity_total, body.maternityFree ?? current.maternity_free));
  const nextPed = Math.max(0, Math.min(current.pediatric_total, body.pediatricFree ?? current.pediatric_free));
  const nextErLoad = Math.max(0, Math.min(current.er_capacity + 10, body.erLoad ?? current.er_load));
  const nextO2 = Math.max(0, body.oxygenCylinders ?? current.oxygen_cylinders);
  const nextVent = Math.max(0, body.ventilatorsFree ?? current.ventilators_free);
  const nextBlood = body.bloodUnitsByGroup
    ? JSON.stringify(body.bloodUnitsByGroup)
    : current.blood_units_json;

  db.prepare(`
    UPDATE hospitals
    SET icu_free = ?, trauma_free = ?, general_free = ?, maternity_free = ?,
        pediatric_free = ?, er_load = ?, oxygen_cylinders = ?, ventilators_free = ?,
        blood_units_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextIcu,
    nextTrauma,
    nextGeneral,
    nextMat,
    nextPed,
    nextErLoad,
    nextO2,
    nextVent,
    nextBlood,
    now,
    id
  );

  logAuditEvent(
    'CAPACITY_UPDATED',
    session.displayName,
    `${current.name} updated beds (ICU: ${nextIcu}, Trauma: ${nextTrauma}, General: ${nextGeneral}, O2: ${nextO2}).`
  );
  broadcastState();
  res.json({ ok: true });
});

app.post('/api/hospitals/:id/requests/:sosId/respond', (req, res) => {
  const session = getAuthenticatedStaff(req);
  const { id, sosId } = req.params;
  const { decision } = req.body as { decision?: 'approve_hold' | 'allocate_bed' | 'decline' };

  if (!session || session.hospitalId !== id) {
    res.status(403).json({ error: 'Unauthorized: sign in with this hospital staff account.' });
    return;
  }

  const sos = db.prepare(`SELECT * FROM sos_requests WHERE id = ?`).get(sosId) as
    | { id: string; bed_type_requested: string; patient_count: number; target_hospital_id: string }
    | undefined;
  const hosp = db.prepare(`SELECT * FROM hospitals WHERE id = ?`).get(id) as
    | DbHospitalRow
    | undefined;

  if (!sos || !hosp) {
    res.status(404).json({ error: 'SOS request or hospital not found' });
    return;
  }

  const now = new Date().toISOString();

  if (decision === 'approve_hold') {
    db.prepare(
      `UPDATE sos_requests SET bed_request_status = 'approved', target_hospital_id = ?, updated_at = ? WHERE id = ?`
    ).run(id, now, sosId);
    logAuditEvent('BED_HOLD_APPROVED', session.displayName, `${hosp.name} approved bed hold for ${sosId}.`);
  } else if (decision === 'allocate_bed') {
    const colMap: Record<string, keyof DbHospitalRow> = {
      icu: 'icu_free',
      trauma: 'trauma_free',
      general: 'general_free',
      maternity: 'maternity_free',
      pediatric: 'pediatric_free',
    };
    const bedCol = colMap[sos.bed_type_requested] ?? 'icu_free';
    const currentCount = Number(hosp[bedCol]) || 0;
    const nextCount = Math.max(0, currentCount - Math.max(1, sos.patient_count));

    db.prepare(`UPDATE hospitals SET ${bedCol} = ?, er_load = er_load + 1, updated_at = ? WHERE id = ?`).run(
      nextCount,
      now,
      id
    );
    db.prepare(
      `UPDATE sos_requests SET bed_request_status = 'allocated', status = 'admitted', target_hospital_id = ?, updated_at = ? WHERE id = ?`
    ).run(id, now, sosId);
    db.prepare(
      `UPDATE ambulances SET status = 'available', assigned_sos_id = NULL, target_hospital_id = NULL WHERE assigned_sos_id = ?`
    ).run(sosId);

    logAuditEvent(
      'BED_ALLOCATED',
      session.displayName,
      `${hosp.name} allocated ${sos.bed_type_requested.toUpperCase()} bed for ${sosId} (${nextCount} remaining).`
    );
  } else if (decision === 'decline') {
    db.prepare(
      `UPDATE sos_requests SET bed_request_status = 'declined', updated_at = ? WHERE id = ?`
    ).run(now, sosId);
    logAuditEvent('BED_DECLINED', session.displayName, `${hosp.name} declined bed request for ${sosId}; rerouting required.`);
  }

  broadcastState();
  res.json({ ok: true });
});

// Hospital Staff ONLY: View & Verify "Join as Social Service Person" Applications
app.get('/api/hospitals/social-workers', (req, res) => {
  const session = getAuthenticatedStaff(req);
  if (!session) {
    res.status(401).json({ error: 'Hospital staff authentication required.' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT c.id, c.full_name, c.phone, c.address, c.volunteer_note, c.social_status,
              c.verified_by_hospital_id, c.verified_at, c.created_at,
              h.name as verified_hospital_name
       FROM citizen_users c
       LEFT JOIN hospitals h ON h.id = c.verified_by_hospital_id
       WHERE c.account_type = 'social_worker'
       ORDER BY CASE c.social_status WHEN 'pending' THEN 0 WHEN 'verified' THEN 1 ELSE 2 END, c.created_at DESC`
    )
    .all()
    .map((r: unknown) => {
      const row = r as {
        id: string;
        full_name: string;
        phone: string;
        address: string;
        volunteer_note: string;
        social_status: 'pending' | 'verified' | 'rejected';
        verified_by_hospital_id: string | null;
        verified_hospital_name: string | null;
        verified_at: string | null;
        created_at: string;
      };
      return {
        id: row.id,
        fullName: row.full_name,
        phone: row.phone,
        address: row.address,
        volunteerNote: row.volunteer_note,
        socialStatus: row.social_status,
        verifiedByHospitalId: row.verified_by_hospital_id,
        verifiedByHospitalName: row.verified_hospital_name,
        verifiedAt: row.verified_at,
        createdAt: row.created_at,
      };
    });

  res.json({ applications: rows });
});

app.post('/api/hospitals/social-workers/:userId/verify', (req, res) => {
  const session = getAuthenticatedStaff(req);
  if (!session) {
    res.status(403).json({ error: 'Only verified hospital staff can approve social service accounts.' });
    return;
  }

  const { userId } = req.params;
  const { decision } = req.body as { decision?: 'verify' | 'reject' };
  if (decision !== 'verify' && decision !== 'reject') {
    res.status(400).json({ error: 'Decision must be "verify" or "reject".' });
    return;
  }

  const target = db
    .prepare(`SELECT * FROM citizen_users WHERE id = ? AND account_type = 'social_worker'`)
    .get(userId) as DbCitizenRow | undefined;

  if (!target) {
    res.status(404).json({ error: 'Social worker application not found.' });
    return;
  }

  const now = new Date().toISOString();
  const nextStatus = decision === 'verify' ? 'verified' : 'rejected';

  db.prepare(
    `UPDATE citizen_users SET social_status = ?, verified_by_hospital_id = ?, verified_at = ? WHERE id = ?`
  ).run(nextStatus, session.hospitalId, now, userId);

  const hosp = db.prepare(`SELECT name FROM hospitals WHERE id = ?`).get(session.hospitalId) as
    | { name: string }
    | undefined;
  const hospName = hosp?.name || 'Hospital Desk';

  logAuditEvent(
    decision === 'verify' ? 'SOCIAL_WORKER_VERIFIED' : 'SOCIAL_WORKER_REJECTED',
    session.displayName,
    decision === 'verify'
      ? `${hospName} verified ${target.full_name} (${target.phone}) as Social Service Person (30 tokens / 4h unlocked).`
      : `${hospName} declined social worker request for ${target.full_name}; remains standard user (3 tokens / 4h).`
  );

  broadcastState();
  res.json({ ok: true, socialStatus: nextStatus });
});

// ---- INTER-HOSPITAL TRANSFERS (Clinician Auth Mandated) ----

app.post('/api/transfers', (req, res) => {
  const { patientRef, fromHospitalId, toHospitalId, bedType, urgency, authorisedBy, notes } =
    req.body as {
      patientRef?: string;
      fromHospitalId?: string;
      toHospitalId?: string;
      bedType?: string;
      urgency?: string;
      authorisedBy?: string;
      notes?: string;
    };

  if (!authorisedBy || !authorisedBy.trim()) {
    res.status(400).json({
      error: 'Certified clinician authorization (authorisedBy) is mandatory before reallocating beds.',
    });
    return;
  }
  if (!fromHospitalId || !toHospitalId || fromHospitalId === toHospitalId) {
    res.status(400).json({ error: 'Select distinct origin and receiving hospitals.' });
    return;
  }

  const now = new Date().toISOString();
  const id = `TRF-${Math.floor(1000 + Math.random() * 8999)}`;

  db.prepare(`
    INSERT INTO transfers (id, patient_ref, from_hospital_id, to_hospital_id, bed_type, urgency, authorised_by, notes, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)
  `).run(
    id,
    patientRef?.trim() || 'PT-TRANSFER',
    fromHospitalId,
    toHospitalId,
    bedType || 'icu',
    urgency || 'urgent',
    authorisedBy.trim(),
    notes?.trim() || '',
    now
  );

  // Decrement receiving bed & increment origin free bed
  const col =
    bedType === 'trauma'
      ? 'trauma_free'
      : bedType === 'general'
      ? 'general_free'
      : 'icu_free';
  db.prepare(`UPDATE hospitals SET ${col} = MAX(0, ${col} - 1), updated_at = ? WHERE id = ?`).run(
    now,
    toHospitalId
  );

  logAuditEvent(
    'PATIENT_TRANSFER',
    authorisedBy.trim(),
    `Authorized transfer ${id} (${bedType || 'icu'}) from ${fromHospitalId} to ${toHospitalId}.`
  );
  broadcastState();
  res.json({ ok: true, id });
});

// ---- SUPPLY GAP SCAN & REALLOCATION ----

app.get('/api/supplies/scan', (_req, res) => {
  const hospitals = db.prepare(`SELECT * FROM hospitals`).all() as DbHospitalRow[];
  const gaps: Array<{
    item: string;
    deficitHospitalId: string;
    deficitHospitalName: string;
    deficitValue: number;
    donorHospitalId: string;
    donorHospitalName: string;
    donorValue: number;
    recommendedQty: number;
  }> = [];

  // Oxygen cylinder check (< 20 threshold vs > 45 surplus)
  const o2Deficits = hospitals.filter((h) => h.oxygen_cylinders < 20);
  const o2Donors = [...hospitals]
    .filter((h) => h.oxygen_cylinders >= 45)
    .sort((a, b) => b.oxygen_cylinders - a.oxygen_cylinders);

  for (const def of o2Deficits) {
    const donor = o2Donors[0];
    if (donor && donor.id !== def.id) {
      gaps.push({
        item: 'Oxygen Cylinders',
        deficitHospitalId: def.id,
        deficitHospitalName: def.name,
        deficitValue: def.oxygen_cylinders,
        donorHospitalId: donor.id,
        donorHospitalName: donor.name,
        donorValue: donor.oxygen_cylinders,
        recommendedQty: 12,
      });
    }
  }

  // Ventilator check (<= 2 threshold vs >= 6 surplus)
  const ventDeficits = hospitals.filter((h) => h.ventilators_free <= 2);
  const ventDonors = [...hospitals]
    .filter((h) => h.ventilators_free >= 6)
    .sort((a, b) => b.ventilators_free - a.ventilators_free);

  for (const def of ventDeficits) {
    const donor = ventDonors[0];
    if (donor && donor.id !== def.id) {
      gaps.push({
        item: 'Portable Ventilators',
        deficitHospitalId: def.id,
        deficitHospitalName: def.name,
        deficitValue: def.ventilators_free,
        donorHospitalId: donor.id,
        donorHospitalName: donor.name,
        donorValue: donor.ventilators_free,
        recommendedQty: 2,
      });
    }
  }

  res.json({ gaps });
});

app.post('/api/supplies/reallocate', (req, res) => {
  const { fromHospitalId, toHospitalId, item, quantity } = req.body as {
    fromHospitalId?: string;
    toHospitalId?: string;
    item?: string;
    quantity?: number;
  };
  if (!fromHospitalId || !toHospitalId || !item || !quantity) {
    res.status(400).json({ error: 'Missing supply transfer fields' });
    return;
  }

  const now = new Date().toISOString();
  const id = `SUP-${Math.floor(1000 + Math.random() * 8999)}`;

  if (item === 'Oxygen Cylinders') {
    db.prepare(`UPDATE hospitals SET oxygen_cylinders = MAX(0, oxygen_cylinders - ?), updated_at = ? WHERE id = ?`).run(
      quantity,
      now,
      fromHospitalId
    );
    db.prepare(`UPDATE hospitals SET oxygen_cylinders = oxygen_cylinders + ?, updated_at = ? WHERE id = ?`).run(
      quantity,
      now,
      toHospitalId
    );
  } else if (item === 'Portable Ventilators') {
    db.prepare(`UPDATE hospitals SET ventilators_free = MAX(0, ventilators_free - ?), updated_at = ? WHERE id = ?`).run(
      quantity,
      now,
      fromHospitalId
    );
    db.prepare(`UPDATE hospitals SET ventilators_free = ventilators_free + ?, updated_at = ? WHERE id = ?`).run(
      quantity,
      now,
      toHospitalId
    );
  }

  db.prepare(
    `INSERT INTO supply_transfers (id, from_hospital_id, to_hospital_id, item_name, quantity, status, created_at) VALUES (?, ?, ?, ?, ?, 'dispatched', ?)`
  ).run(id, fromHospitalId, toHospitalId, item, quantity, now);

  logAuditEvent('SUPPLY_REALLOCATED', 'Supply Coordinator', `Transferred ${quantity} ${item} (${fromHospitalId} -> ${toHospitalId}).`);
  broadcastState();
  res.json({ ok: true, id });
});

// ---- CRISIS SURGE SIMULATOR & RESET ----

app.post('/api/admin/surge', (req, res) => {
  const { scenario } = req.body as { scenario?: string };
  const now = new Date().toISOString();

  if (scenario === 'building_collapse') {
    db.prepare(`UPDATE hospitals SET er_load = MIN(er_capacity, er_load + 14), icu_free = MAX(0, icu_free - 3), trauma_free = MAX(0, trauma_free - 2), updated_at = ? WHERE id IN ('hosp-gangaram', 'hosp-rml')`).run(now);
    db.prepare(`INSERT INTO sos_requests (id, session_id, caller_name, caller_phone, caller_role, location_address, access_notes, lat, lng, incident_category, priority, consciousness_status, breathing_status, patient_count, equipment_needs_json, assigned_unit_id, target_hospital_id, bed_request_status, bed_type_requested, status, ai_rationale, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      `SOS-${Math.floor(2000 + Math.random() * 900)}`,
      'SURGE-COLLAPSE',
      'Sector Fire Officer',
      '101',
      'admin_dispatcher',
      'Pusa Road Structure Collapse, Karol Bagh',
      'Heavy rescue staging lane',
      28.6442,
      77.1855,
      'trauma_injury',
      'P1_IMMEDIATE_ALS',
      'drowsy_confused',
      'labored_short',
      4,
      JSON.stringify(['Trauma Bay', 'ICU Bed', 'Blood Bank Access']),
      'AMB-14',
      'hosp-gangaram',
      'pending',
      'trauma',
      'dispatched',
      'Surge Trauma Event: 4 trauma casualties routed to Sir Ganga Ram & RML.',
      now,
      now
    );
    logAuditEvent('CRISIS_SURGE', 'Simulator', 'Triggered Building Collapse surge in Central Delhi.');
  } else if (scenario === 'highway_pileup') {
    db.prepare(`UPDATE hospitals SET er_load = MIN(er_capacity, er_load + 12), trauma_free = MAX(0, trauma_free - 3), updated_at = ? WHERE id IN ('hosp-aiims', 'hosp-safdarjung')`).run(now);
    logAuditEvent('CRISIS_SURGE', 'Simulator', 'Triggered Ring Road Highway Pileup surge in South Delhi.');
  } else if (scenario === 'yamuna_flood') {
    db.prepare(`UPDATE hospitals SET er_load = MIN(er_capacity, er_load + 10), oxygen_cylinders = MAX(5, oxygen_cylinders - 25), updated_at = ? WHERE id IN ('hosp-lnjp', 'hosp-apollo')`).run(now);
    logAuditEvent('CRISIS_SURGE', 'Simulator', 'Triggered Yamuna Flood respiratory & evacuation surge in East Corridor.');
  }

  broadcastState();
  res.json({ ok: true });
});

app.post('/api/admin/reset', (_req, res) => {
  resetToBaseline();
  broadcastState();
  res.json({ ok: true });
});

// ---- VITE DEV MIDDLEWARE / STATIC SPA FALLBACK ----

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vanya Full-Stack Server listening on http://localhost:${PORT}`);
  });
}

startServer();
