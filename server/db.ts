import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'vision.db');
export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (candidate.length !== original.length) return false;
  return crypto.timingSafeEqual(candidate, original);
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS hospitals (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      zone TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      er_load INTEGER NOT NULL,
      er_capacity INTEGER NOT NULL,
      icu_free INTEGER NOT NULL,
      icu_total INTEGER NOT NULL,
      trauma_free INTEGER NOT NULL,
      trauma_total INTEGER NOT NULL,
      general_free INTEGER NOT NULL,
      general_total INTEGER NOT NULL,
      maternity_free INTEGER NOT NULL,
      maternity_total INTEGER NOT NULL,
      pediatric_free INTEGER NOT NULL,
      pediatric_total INTEGER NOT NULL,
      oxygen_cylinders INTEGER NOT NULL,
      ventilators_free INTEGER NOT NULL,
      blood_units_json TEXT NOT NULL,
      capabilities_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hospital_staff (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ambulances (
      unit_id TEXT PRIMARY KEY,
      tier TEXT NOT NULL,
      zone TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      status TEXT NOT NULL,
      assigned_sos_id TEXT,
      target_hospital_id TEXT,
      eta_minutes INTEGER NOT NULL,
      equipment_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sos_requests (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      caller_name TEXT NOT NULL DEFAULT '',
      caller_phone TEXT NOT NULL DEFAULT '',
      caller_role TEXT NOT NULL DEFAULT 'family_bystander',
      location_address TEXT NOT NULL,
      access_notes TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      incident_category TEXT NOT NULL,
      priority TEXT NOT NULL,
      consciousness_status TEXT NOT NULL DEFAULT 'unknown',
      breathing_status TEXT NOT NULL DEFAULT 'unknown',
      patient_count INTEGER NOT NULL DEFAULT 1,
      equipment_needs_json TEXT NOT NULL DEFAULT '[]',
      assigned_unit_id TEXT,
      target_hospital_id TEXT,
      bed_request_status TEXT NOT NULL DEFAULT 'none',
      bed_type_requested TEXT NOT NULL DEFAULT 'icu',
      status TEXT NOT NULL DEFAULT 'intake',
      ai_rationale TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transfers (
      id TEXT PRIMARY KEY,
      patient_ref TEXT NOT NULL,
      from_hospital_id TEXT NOT NULL,
      to_hospital_id TEXT NOT NULL,
      bed_type TEXT NOT NULL,
      urgency TEXT NOT NULL,
      authorised_by TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS supply_transfers (
      id TEXT PRIMARY KEY,
      from_hospital_id TEXT NOT NULL,
      to_hospital_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'dispatched',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      actor TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS citizen_users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      phone_normalized TEXT UNIQUE NOT NULL,
      address TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'standard',
      social_status TEXT NOT NULL DEFAULT 'none',
      volunteer_note TEXT NOT NULL DEFAULT '',
      verified_by_hospital_id TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS request_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES citizen_users(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL,
      sos_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, session_id)
    );
  `);

  const sosCols = db.prepare(`PRAGMA table_info(sos_requests)`).all() as Array<{ name: string }>;
  if (!sosCols.some((c) => c.name === 'user_id')) {
    db.exec(`ALTER TABLE sos_requests ADD COLUMN user_id TEXT`);
  }
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function logAuditEvent(eventType: string, actor: string, message: string): void {
  db.prepare(
    `INSERT INTO audit_events (event_type, actor, message, created_at) VALUES (?, ?, ?, ?)`
  ).run(eventType, actor, message, new Date().toISOString());
}

interface HospitalSeed {
  id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  er_load: number;
  er_capacity: number;
  icu_free: number;
  icu_total: number;
  trauma_free: number;
  trauma_total: number;
  general_free: number;
  general_total: number;
  maternity_free: number;
  maternity_total: number;
  pediatric_free: number;
  pediatric_total: number;
  oxygen_cylinders: number;
  ventilators_free: number;
  blood_units: Record<string, number>;
  capabilities: string[];
  username: string;
  display_name: string;
}

const REGIONAL_HOSPITALS_SEED: HospitalSeed[] = [
  // ==================== DELHI (10) ====================
  {
    id: 'hosp-gangaram',
    name: 'Sir Ganga Ram Hospital',
    zone: 'Karol Bagh · Delhi',
    lat: 28.6388,
    lng: 77.1897,
    er_load: 24,
    er_capacity: 40,
    icu_free: 7,
    icu_total: 24,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 22,
    general_total: 60,
    maternity_free: 5,
    maternity_total: 12,
    pediatric_free: 6,
    pediatric_total: 14,
    oxygen_cylinders: 52,
    ventilators_free: 6,
    blood_units: { 'O-': 8, 'O+': 18, 'A+': 15, 'B+': 14, 'AB+': 6 },
    capabilities: ['Level 1 Trauma', 'Respiratory ICU', 'Cardiac Cath Lab', 'Stroke Center'],
    username: 'gangaram',
    display_name: 'Dr. Ananya Verma · Bed Desk',
  },
  {
    id: 'hosp-rml',
    name: 'Dr. RML Hospital',
    zone: 'Connaught Place · Delhi',
    lat: 28.6261,
    lng: 77.2022,
    er_load: 31,
    er_capacity: 45,
    icu_free: 5,
    icu_total: 20,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 19,
    general_total: 55,
    maternity_free: 3,
    maternity_total: 10,
    pediatric_free: 4,
    pediatric_total: 12,
    oxygen_cylinders: 44,
    ventilators_free: 5,
    blood_units: { 'O-': 5, 'O+': 16, 'A+': 11, 'B+': 13, 'AB+': 4 },
    capabilities: ['Central Emergency', 'Cardiac Care', 'Respiratory ICU', 'Burn Stabilization'],
    username: 'rml',
    display_name: 'RML ER Control Desk',
  },
  {
    id: 'hosp-aiims',
    name: 'AIIMS Trauma Center',
    zone: 'Ansari Nagar · South Delhi',
    lat: 28.5672,
    lng: 77.2100,
    er_load: 42,
    er_capacity: 52,
    icu_free: 4,
    icu_total: 32,
    trauma_free: 7,
    trauma_total: 16,
    general_free: 14,
    general_total: 60,
    maternity_free: 2,
    maternity_total: 8,
    pediatric_free: 5,
    pediatric_total: 15,
    oxygen_cylinders: 68,
    ventilators_free: 7,
    blood_units: { 'O-': 12, 'O+': 26, 'A+': 20, 'B+': 22, 'AB+': 9 },
    capabilities: ['Level 1 Trauma', 'Neurosurgical Bay', 'Rapid Blood Bank', 'Burn Stabilization'],
    username: 'aiims',
    display_name: 'AIIMS Trauma Bed Coordinator',
  },
  {
    id: 'hosp-lnjp',
    name: 'Lok Nayak (LNJP) Hospital',
    zone: 'Delhi Gate · Old Delhi',
    lat: 28.6383,
    lng: 77.2392,
    er_load: 34,
    er_capacity: 48,
    icu_free: 6,
    icu_total: 22,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 25,
    general_total: 70,
    maternity_free: 6,
    maternity_total: 16,
    pediatric_free: 7,
    pediatric_total: 18,
    oxygen_cylinders: 39,
    ventilators_free: 4,
    blood_units: { 'O-': 4, 'O+': 14, 'A+': 12, 'B+': 10, 'AB+': 5 },
    capabilities: ['Obstetric & Neonatal ICU', 'General Emergency', 'Transfer Hub', 'Respiratory ICU'],
    username: 'lnjp',
    display_name: 'LNJP Admissions Desk',
  },
  {
    id: 'hosp-safdarjung',
    name: 'Safdarjung Medical Center',
    zone: 'Ring Road · South Delhi',
    lat: 28.5685,
    lng: 77.2067,
    er_load: 29,
    er_capacity: 46,
    icu_free: 8,
    icu_total: 26,
    trauma_free: 5,
    trauma_total: 14,
    general_free: 28,
    general_total: 65,
    maternity_free: 8,
    maternity_total: 18,
    pediatric_free: 6,
    pediatric_total: 16,
    oxygen_cylinders: 59,
    ventilators_free: 8,
    blood_units: { 'O-': 9, 'O+': 21, 'A+': 17, 'B+': 15, 'AB+': 7 },
    capabilities: ['Obstetric & Neonatal ICU', 'Level 1 Trauma', 'Burn Stabilization', 'Pediatric Acute'],
    username: 'safdarjung',
    display_name: 'Safdarjung Bed Management',
  },
  {
    id: 'hosp-max-saket',
    name: 'Max Super Speciality Saket',
    zone: 'Saket · South Delhi',
    lat: 28.5276,
    lng: 77.2119,
    er_load: 19,
    er_capacity: 38,
    icu_free: 9,
    icu_total: 24,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 21,
    general_total: 50,
    maternity_free: 4,
    maternity_total: 10,
    pediatric_free: 5,
    pediatric_total: 12,
    oxygen_cylinders: 64,
    ventilators_free: 9,
    blood_units: { 'O-': 10, 'O+': 19, 'A+': 16, 'B+': 16, 'AB+': 8 },
    capabilities: ['Cardiac Cath Lab', 'Stroke Center', 'Respiratory ICU', 'Transfer Hub'],
    username: 'maxsaket',
    display_name: 'Max Saket Emergency Desk',
  },
  {
    id: 'hosp-apollo',
    name: 'Indraprastha Apollo Hospital',
    zone: 'Sarita Vihar · South East Delhi',
    lat: 28.5409,
    lng: 77.2834,
    er_load: 21,
    er_capacity: 40,
    icu_free: 8,
    icu_total: 24,
    trauma_free: 5,
    trauma_total: 10,
    general_free: 24,
    general_total: 52,
    maternity_free: 5,
    maternity_total: 10,
    pediatric_free: 4,
    pediatric_total: 10,
    oxygen_cylinders: 54,
    ventilators_free: 7,
    blood_units: { 'O-': 7, 'O+': 17, 'A+': 14, 'B+': 14, 'AB+': 6 },
    capabilities: ['Cardiac Cath Lab', 'Level 1 Trauma', 'Neurosurgical Bay', 'Stroke Center'],
    username: 'apollo',
    display_name: 'Apollo Bed Allocation Desk',
  },
  {
    id: 'hosp-northern-er',
    name: 'Northern Emergency Care',
    zone: 'Model Town · North Delhi',
    lat: 28.7024,
    lng: 77.1932,
    er_load: 28,
    er_capacity: 30,
    icu_free: 0,
    icu_total: 10,
    trauma_free: 1,
    trauma_total: 6,
    general_free: 6,
    general_total: 32,
    maternity_free: 2,
    maternity_total: 6,
    pediatric_free: 3,
    pediatric_total: 8,
    oxygen_cylinders: 9,
    ventilators_free: 1,
    blood_units: { 'O-': 1, 'O+': 5, 'A+': 4, 'B+': 4, 'AB+': 2 },
    capabilities: ['Urgent Stabilization', 'General Emergency'],
    username: 'northern',
    display_name: 'Northern ER Duty Officer',
  },
  {
    id: 'hosp-blk-max',
    name: 'BLK-Max Super Speciality Hospital',
    zone: 'Pusa Road · Central Delhi',
    lat: 28.6435,
    lng: 77.1795,
    er_load: 22,
    er_capacity: 42,
    icu_free: 10,
    icu_total: 28,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 26,
    general_total: 64,
    maternity_free: 4,
    maternity_total: 12,
    pediatric_free: 5,
    pediatric_total: 14,
    oxygen_cylinders: 62,
    ventilators_free: 8,
    blood_units: { 'O-': 8, 'O+': 20, 'A+': 16, 'B+': 15, 'AB+': 7 },
    capabilities: ['Cardiac Cath Lab', 'Level 1 Trauma', 'Respiratory ICU', 'Neurosurgical Bay'],
    username: 'blkmax',
    display_name: 'BLK-Max Emergency Desk',
  },
  {
    id: 'hosp-manipal-dwarka',
    name: 'Manipal Hospital Dwarka',
    zone: 'Sector 6 Dwarka · West Delhi',
    lat: 28.5921,
    lng: 77.0710,
    er_load: 18,
    er_capacity: 36,
    icu_free: 9,
    icu_total: 24,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 24,
    general_total: 58,
    maternity_free: 6,
    maternity_total: 14,
    pediatric_free: 6,
    pediatric_total: 14,
    oxygen_cylinders: 56,
    ventilators_free: 7,
    blood_units: { 'O-': 7, 'O+': 18, 'A+': 14, 'B+': 14, 'AB+': 5 },
    capabilities: ['Level 1 Trauma', 'Cardiac Cath Lab', 'Obstetric & Neonatal ICU', 'Stroke Center'],
    username: 'manipaldwarka',
    display_name: 'Manipal Dwarka ER Desk',
  },

  // ==================== HARYANA (7) ====================
  {
    id: 'hosp-medanta-ggn',
    name: 'Medanta - The Medicity',
    zone: 'Sector 38 · Gurugram, Haryana',
    lat: 28.4395,
    lng: 77.0406,
    er_load: 28,
    er_capacity: 50,
    icu_free: 14,
    icu_total: 40,
    trauma_free: 6,
    trauma_total: 16,
    general_free: 34,
    general_total: 90,
    maternity_free: 5,
    maternity_total: 14,
    pediatric_free: 7,
    pediatric_total: 18,
    oxygen_cylinders: 88,
    ventilators_free: 12,
    blood_units: { 'O-': 12, 'O+': 28, 'A+': 22, 'B+': 22, 'AB+': 10 },
    capabilities: ['Cardiac Cath Lab', 'Level 1 Trauma', 'Neurosurgical Bay', 'Respiratory ICU'],
    username: 'medantaggn',
    display_name: 'Medanta Gurugram Command Desk',
  },
  {
    id: 'hosp-artemis-ggn',
    name: 'Artemis Hospital Gurugram',
    zone: 'Sector 51 · Gurugram, Haryana',
    lat: 28.4317,
    lng: 77.0725,
    er_load: 20,
    er_capacity: 38,
    icu_free: 8,
    icu_total: 24,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 22,
    general_total: 54,
    maternity_free: 5,
    maternity_total: 12,
    pediatric_free: 5,
    pediatric_total: 12,
    oxygen_cylinders: 54,
    ventilators_free: 7,
    blood_units: { 'O-': 6, 'O+': 18, 'A+': 14, 'B+': 14, 'AB+': 6 },
    capabilities: ['Cardiac Cath Lab', 'Stroke Center', 'Respiratory ICU', 'Obstetric & Neonatal ICU'],
    username: 'artemisggn',
    display_name: 'Artemis ER Admissions',
  },
  {
    id: 'hosp-fortis-ggn',
    name: 'Fortis Memorial Research Institute',
    zone: 'Sector 44 · Gurugram, Haryana',
    lat: 28.4567,
    lng: 77.0723,
    er_load: 25,
    er_capacity: 42,
    icu_free: 9,
    icu_total: 26,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 20,
    general_total: 56,
    maternity_free: 4,
    maternity_total: 10,
    pediatric_free: 6,
    pediatric_total: 14,
    oxygen_cylinders: 60,
    ventilators_free: 8,
    blood_units: { 'O-': 8, 'O+': 20, 'A+': 15, 'B+': 15, 'AB+': 7 },
    capabilities: ['Level 1 Trauma', 'Neurosurgical Bay', 'Cardiac Cath Lab', 'Pediatric Acute'],
    username: 'fortisggn',
    display_name: 'FMRI Gurugram Bed Desk',
  },
  {
    id: 'hosp-asian-fbd',
    name: 'Asian Institute of Medical Sciences',
    zone: 'Sector 21A · Faridabad, Haryana',
    lat: 28.4265,
    lng: 77.3025,
    er_load: 21,
    er_capacity: 36,
    icu_free: 7,
    icu_total: 22,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 21,
    general_total: 52,
    maternity_free: 5,
    maternity_total: 12,
    pediatric_free: 5,
    pediatric_total: 12,
    oxygen_cylinders: 48,
    ventilators_free: 6,
    blood_units: { 'O-': 6, 'O+': 16, 'A+': 12, 'B+': 13, 'AB+': 5 },
    capabilities: ['Cardiac Cath Lab', 'Level 1 Trauma', 'Respiratory ICU', 'General Emergency'],
    username: 'asianfbd',
    display_name: 'Asian Faridabad Bed Desk',
  },
  {
    id: 'hosp-pgims-rohtak',
    name: 'Pt. B.D. Sharma PGIMS Rohtak',
    zone: 'Medical Mor · Rohtak, Haryana',
    lat: 28.8866,
    lng: 76.6095,
    er_load: 36,
    er_capacity: 52,
    icu_free: 9,
    icu_total: 28,
    trauma_free: 6,
    trauma_total: 14,
    general_free: 38,
    general_total: 95,
    maternity_free: 8,
    maternity_total: 20,
    pediatric_free: 7,
    pediatric_total: 18,
    oxygen_cylinders: 62,
    ventilators_free: 8,
    blood_units: { 'O-': 9, 'O+': 24, 'A+': 18, 'B+': 18, 'AB+': 7 },
    capabilities: ['Level 1 Trauma', 'Obstetric & Neonatal ICU', 'General Emergency', 'Respiratory ICU'],
    username: 'pgimsrohtak',
    display_name: 'PGIMS Rohtak Trauma Desk',
  },
  {
    id: 'hosp-kcgmc-karnal',
    name: 'Kalpana Chawla Govt Medical College',
    zone: 'Model Town · Karnal, Haryana',
    lat: 29.6908,
    lng: 76.9890,
    er_load: 24,
    er_capacity: 40,
    icu_free: 6,
    icu_total: 20,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 29,
    general_total: 70,
    maternity_free: 6,
    maternity_total: 15,
    pediatric_free: 6,
    pediatric_total: 14,
    oxygen_cylinders: 46,
    ventilators_free: 6,
    blood_units: { 'O-': 5, 'O+': 16, 'A+': 13, 'B+': 14, 'AB+': 4 },
    capabilities: ['Level 1 Trauma', 'Obstetric & Neonatal ICU', 'General Emergency', 'Transfer Hub'],
    username: 'kcgmckarnal',
    display_name: 'KCGMC Karnal ER Control',
  },
  {
    id: 'hosp-alchemist-pkl',
    name: 'Alchemist Hospital Panchkula',
    zone: 'Sector 21 · Panchkula, Haryana',
    lat: 30.6788,
    lng: 76.8548,
    er_load: 17,
    er_capacity: 34,
    icu_free: 8,
    icu_total: 22,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 22,
    general_total: 52,
    maternity_free: 5,
    maternity_total: 12,
    pediatric_free: 4,
    pediatric_total: 10,
    oxygen_cylinders: 50,
    ventilators_free: 6,
    blood_units: { 'O-': 6, 'O+': 15, 'A+': 12, 'B+': 12, 'AB+': 5 },
    capabilities: ['Cardiac Cath Lab', 'Stroke Center', 'Respiratory ICU', 'Level 1 Trauma'],
    username: 'alchemistpkl',
    display_name: 'Alchemist Panchkula Desk',
  },

  // ==================== UTTAR PRADESH (8) ====================
  {
    id: 'hosp-fortis-noida',
    name: 'Fortis Hospital Noida',
    zone: 'Sector 62 · Noida, UP',
    lat: 28.6184,
    lng: 77.3728,
    er_load: 22,
    er_capacity: 38,
    icu_free: 9,
    icu_total: 26,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 24,
    general_total: 64,
    maternity_free: 4,
    maternity_total: 12,
    pediatric_free: 5,
    pediatric_total: 14,
    oxygen_cylinders: 58,
    ventilators_free: 7,
    blood_units: { 'O-': 8, 'O+': 20, 'A+': 16, 'B+': 17, 'AB+': 7 },
    capabilities: ['Cardiac Cath Lab', 'Stroke Center', 'Level 1 Trauma', 'Respiratory ICU'],
    username: 'fortisnoida',
    display_name: 'Fortis Noida ER Desk',
  },
  {
    id: 'hosp-max-noida',
    name: 'Max Super Speciality Hospital Noida',
    zone: 'Sector 128 · Noida, UP',
    lat: 28.5150,
    lng: 77.3712,
    er_load: 19,
    er_capacity: 38,
    icu_free: 11,
    icu_total: 28,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 27,
    general_total: 66,
    maternity_free: 5,
    maternity_total: 12,
    pediatric_free: 6,
    pediatric_total: 14,
    oxygen_cylinders: 64,
    ventilators_free: 8,
    blood_units: { 'O-': 8, 'O+': 21, 'A+': 16, 'B+': 16, 'AB+': 6 },
    capabilities: ['Cardiac Cath Lab', 'Neurosurgical Bay', 'Level 1 Trauma', 'Respiratory ICU'],
    username: 'maxnoida',
    display_name: 'Max Noida Bed Control',
  },
  {
    id: 'hosp-yashoda-gzb',
    name: 'Yashoda Super Speciality Hospital',
    zone: 'Kaushambi · Ghaziabad, UP',
    lat: 28.6448,
    lng: 77.3228,
    er_load: 23,
    er_capacity: 36,
    icu_free: 7,
    icu_total: 22,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 20,
    general_total: 54,
    maternity_free: 5,
    maternity_total: 12,
    pediatric_free: 5,
    pediatric_total: 12,
    oxygen_cylinders: 50,
    ventilators_free: 6,
    blood_units: { 'O-': 6, 'O+': 17, 'A+': 13, 'B+': 14, 'AB+': 5 },
    capabilities: ['Cardiac Cath Lab', 'Respiratory ICU', 'Obstetric & Neonatal ICU', 'General Emergency'],
    username: 'yashodagzb',
    display_name: 'Yashoda Ghaziabad Desk',
  },
  {
    id: 'hosp-sgpgi-lko',
    name: 'SGPGI Hospital Lucknow',
    zone: 'Raebareli Road · Lucknow, UP',
    lat: 26.7460,
    lng: 80.9355,
    er_load: 38,
    er_capacity: 55,
    icu_free: 11,
    icu_total: 36,
    trauma_free: 6,
    trauma_total: 16,
    general_free: 32,
    general_total: 90,
    maternity_free: 4,
    maternity_total: 12,
    pediatric_free: 6,
    pediatric_total: 18,
    oxygen_cylinders: 92,
    ventilators_free: 11,
    blood_units: { 'O-': 14, 'O+': 30, 'A+': 24, 'B+': 26, 'AB+': 11 },
    capabilities: ['Level 1 Trauma', 'Cardiac Cath Lab', 'Neurosurgical Bay', 'Respiratory ICU'],
    username: 'sgpgilko',
    display_name: 'SGPGI Lucknow Apex Desk',
  },
  {
    id: 'hosp-kgmu-lko',
    name: "King George's Medical University (KGMU)",
    zone: 'Chowk · Lucknow, UP',
    lat: 26.8691,
    lng: 80.9163,
    er_load: 44,
    er_capacity: 60,
    icu_free: 9,
    icu_total: 34,
    trauma_free: 8,
    trauma_total: 20,
    general_free: 36,
    general_total: 110,
    maternity_free: 9,
    maternity_total: 24,
    pediatric_free: 8,
    pediatric_total: 22,
    oxygen_cylinders: 84,
    ventilators_free: 10,
    blood_units: { 'O-': 12, 'O+': 28, 'A+': 22, 'B+': 24, 'AB+': 9 },
    capabilities: ['Level 1 Trauma', 'Obstetric & Neonatal ICU', 'Rapid Blood Bank', 'Burn Stabilization'],
    username: 'kgmulko',
    display_name: 'KGMU Trauma Center Desk',
  },
  {
    id: 'hosp-bhu-vns',
    name: 'Sir Sunderlal Hospital (IMS-BHU)',
    zone: 'Lanka · Varanasi, UP',
    lat: 25.2760,
    lng: 83.0005,
    er_load: 35,
    er_capacity: 50,
    icu_free: 8,
    icu_total: 28,
    trauma_free: 7,
    trauma_total: 16,
    general_free: 34,
    general_total: 92,
    maternity_free: 7,
    maternity_total: 18,
    pediatric_free: 6,
    pediatric_total: 16,
    oxygen_cylinders: 72,
    ventilators_free: 9,
    blood_units: { 'O-': 9, 'O+': 24, 'A+': 18, 'B+': 20, 'AB+': 8 },
    capabilities: ['Level 1 Trauma', 'Cardiac Care', 'Obstetric & Neonatal ICU', 'Respiratory ICU'],
    username: 'bhuvns',
    display_name: 'BHU Varanasi Trauma Desk',
  },
  {
    id: 'hosp-llrm-mrt',
    name: 'LLRM Medical College Hospital',
    zone: 'Garh Road · Meerut, UP',
    lat: 28.9602,
    lng: 77.7524,
    er_load: 26,
    er_capacity: 42,
    icu_free: 6,
    icu_total: 20,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 28,
    general_total: 74,
    maternity_free: 6,
    maternity_total: 16,
    pediatric_free: 5,
    pediatric_total: 14,
    oxygen_cylinders: 48,
    ventilators_free: 5,
    blood_units: { 'O-': 5, 'O+': 16, 'A+': 12, 'B+': 14, 'AB+': 5 },
    capabilities: ['Level 1 Trauma', 'General Emergency', 'Obstetric & Neonatal ICU', 'Transfer Hub'],
    username: 'llrmmrt',
    display_name: 'LLRM Meerut ER Desk',
  },
  {
    id: 'hosp-snmc-agra',
    name: 'S.N. Medical College Hospital',
    zone: 'Moti Katra · Agra, UP',
    lat: 27.1852,
    lng: 78.0150,
    er_load: 29,
    er_capacity: 44,
    icu_free: 7,
    icu_total: 22,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 30,
    general_total: 80,
    maternity_free: 6,
    maternity_total: 16,
    pediatric_free: 6,
    pediatric_total: 15,
    oxygen_cylinders: 52,
    ventilators_free: 6,
    blood_units: { 'O-': 6, 'O+': 18, 'A+': 14, 'B+': 15, 'AB+': 5 },
    capabilities: ['Level 1 Trauma', 'General Emergency', 'Obstetric & Neonatal ICU', 'Burn Stabilization'],
    username: 'snmcagra',
    display_name: 'SNMC Agra Admissions Desk',
  },

  // ==================== CHANDIGARH (3) ====================
  {
    id: 'hosp-pgimer-chd',
    name: 'PGIMER Chandigarh',
    zone: 'Sector 12 · Chandigarh',
    lat: 30.7649,
    lng: 76.7750,
    er_load: 44,
    er_capacity: 60,
    icu_free: 10,
    icu_total: 42,
    trauma_free: 8,
    trauma_total: 20,
    general_free: 29,
    general_total: 96,
    maternity_free: 6,
    maternity_total: 18,
    pediatric_free: 8,
    pediatric_total: 24,
    oxygen_cylinders: 110,
    ventilators_free: 14,
    blood_units: { 'O-': 15, 'O+': 34, 'A+': 28, 'B+': 30, 'AB+': 13 },
    capabilities: ['Level 1 Trauma', 'Neurosurgical Bay', 'Cardiac Cath Lab', 'Rapid Blood Bank'],
    username: 'pgimerchd',
    display_name: 'PGIMER Advanced Trauma Desk',
  },
  {
    id: 'hosp-gmch32-chd',
    name: 'GMCH Sector 32 Chandigarh',
    zone: 'Sector 32 · Chandigarh',
    lat: 30.7082,
    lng: 76.7779,
    er_load: 30,
    er_capacity: 46,
    icu_free: 7,
    icu_total: 24,
    trauma_free: 6,
    trauma_total: 14,
    general_free: 27,
    general_total: 76,
    maternity_free: 7,
    maternity_total: 18,
    pediatric_free: 6,
    pediatric_total: 16,
    oxygen_cylinders: 66,
    ventilators_free: 8,
    blood_units: { 'O-': 9, 'O+': 22, 'A+': 18, 'B+': 19, 'AB+': 7 },
    capabilities: ['Level 1 Trauma', 'Obstetric & Neonatal ICU', 'Respiratory ICU', 'General Emergency'],
    username: 'gmch32',
    display_name: 'GMCH-32 Emergency Control',
  },
  {
    id: 'hosp-gmsh16-chd',
    name: 'GMSH Sector 16 Multi-Specialty',
    zone: 'Sector 16 · Chandigarh',
    lat: 30.7478,
    lng: 76.7753,
    er_load: 24,
    er_capacity: 38,
    icu_free: 5,
    icu_total: 18,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 26,
    general_total: 68,
    maternity_free: 8,
    maternity_total: 20,
    pediatric_free: 7,
    pediatric_total: 16,
    oxygen_cylinders: 52,
    ventilators_free: 5,
    blood_units: { 'O-': 6, 'O+': 18, 'A+': 14, 'B+': 15, 'AB+': 6 },
    capabilities: ['Obstetric & Neonatal ICU', 'General Emergency', 'Pediatric Acute', 'Transfer Hub'],
    username: 'gmsh16',
    display_name: 'GMSH-16 Admissions Desk',
  },

  // ==================== PUNJAB (7) ====================
  {
    id: 'hosp-fortis-mohali',
    name: 'Fortis Hospital Mohali',
    zone: 'Phase 8 · Mohali, Punjab',
    lat: 30.6957,
    lng: 76.7316,
    er_load: 22,
    er_capacity: 42,
    icu_free: 11,
    icu_total: 30,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 26,
    general_total: 66,
    maternity_free: 5,
    maternity_total: 12,
    pediatric_free: 5,
    pediatric_total: 14,
    oxygen_cylinders: 72,
    ventilators_free: 9,
    blood_units: { 'O-': 9, 'O+': 23, 'A+': 18, 'B+': 19, 'AB+': 8 },
    capabilities: ['Cardiac Cath Lab', 'Stroke Center', 'Level 1 Trauma', 'Respiratory ICU'],
    username: 'fortismohali',
    display_name: 'Fortis Mohali Cardiac & ER Desk',
  },
  {
    id: 'hosp-dmch-ldh',
    name: 'Dayanand Medical College (DMCH)',
    zone: 'Tagore Nagar · Ludhiana, Punjab',
    lat: 30.9145,
    lng: 75.8235,
    er_load: 32,
    er_capacity: 50,
    icu_free: 12,
    icu_total: 36,
    trauma_free: 7,
    trauma_total: 16,
    general_free: 35,
    general_total: 90,
    maternity_free: 6,
    maternity_total: 16,
    pediatric_free: 7,
    pediatric_total: 18,
    oxygen_cylinders: 84,
    ventilators_free: 10,
    blood_units: { 'O-': 11, 'O+': 28, 'A+': 22, 'B+': 24, 'AB+': 11 },
    capabilities: ['Cardiac Cath Lab', 'Level 1 Trauma', 'Stroke Center', 'Respiratory ICU'],
    username: 'dmchldh',
    display_name: 'DMCH Ludhiana Hero Heart & ER Desk',
  },
  {
    id: 'hosp-cmc-ldh',
    name: 'Christian Medical College (CMC)',
    zone: 'Brown Road · Ludhiana, Punjab',
    lat: 30.9110,
    lng: 75.8624,
    er_load: 27,
    er_capacity: 44,
    icu_free: 8,
    icu_total: 26,
    trauma_free: 6,
    trauma_total: 14,
    general_free: 30,
    general_total: 82,
    maternity_free: 7,
    maternity_total: 18,
    pediatric_free: 6,
    pediatric_total: 16,
    oxygen_cylinders: 68,
    ventilators_free: 8,
    blood_units: { 'O-': 8, 'O+': 22, 'A+': 17, 'B+': 19, 'AB+': 7 },
    capabilities: ['Level 1 Trauma', 'Obstetric & Neonatal ICU', 'Neurosurgical Bay', 'Burn Stabilization'],
    username: 'cmcldh',
    display_name: 'CMC Ludhiana Emergency Desk',
  },
  {
    id: 'hosp-gmc-asr',
    name: 'Guru Nanak Dev Hospital (GMC Amritsar)',
    zone: 'Majitha Road · Amritsar, Punjab',
    lat: 31.6531,
    lng: 74.8878,
    er_load: 31,
    er_capacity: 48,
    icu_free: 7,
    icu_total: 24,
    trauma_free: 6,
    trauma_total: 14,
    general_free: 34,
    general_total: 90,
    maternity_free: 7,
    maternity_total: 18,
    pediatric_free: 6,
    pediatric_total: 16,
    oxygen_cylinders: 64,
    ventilators_free: 7,
    blood_units: { 'O-': 7, 'O+': 20, 'A+': 16, 'B+': 18, 'AB+': 6 },
    capabilities: ['Level 1 Trauma', 'Obstetric & Neonatal ICU', 'General Emergency', 'Respiratory ICU'],
    username: 'gmcamritsar',
    display_name: 'GMC Amritsar ER Control',
  },
  {
    id: 'hosp-aiims-bti',
    name: 'AIIMS Bathinda',
    zone: 'Mandi Dabwali Rd · Bathinda, Punjab',
    lat: 30.1456,
    lng: 74.9389,
    er_load: 20,
    er_capacity: 40,
    icu_free: 10,
    icu_total: 28,
    trauma_free: 6,
    trauma_total: 14,
    general_free: 32,
    general_total: 80,
    maternity_free: 6,
    maternity_total: 14,
    pediatric_free: 7,
    pediatric_total: 16,
    oxygen_cylinders: 70,
    ventilators_free: 9,
    blood_units: { 'O-': 8, 'O+': 22, 'A+': 17, 'B+': 18, 'AB+': 6 },
    capabilities: ['Level 1 Trauma', 'Cardiac Care', 'Respiratory ICU', 'Pediatric Acute'],
    username: 'aiimsbti',
    display_name: 'AIIMS Bathinda Emergency Desk',
  },
  {
    id: 'hosp-patel-jal',
    name: 'Patel Hospital Jalandhar',
    zone: 'Civil Lines · Jalandhar, Punjab',
    lat: 31.3204,
    lng: 75.5762,
    er_load: 18,
    er_capacity: 34,
    icu_free: 7,
    icu_total: 20,
    trauma_free: 4,
    trauma_total: 10,
    general_free: 22,
    general_total: 56,
    maternity_free: 4,
    maternity_total: 10,
    pediatric_free: 5,
    pediatric_total: 12,
    oxygen_cylinders: 48,
    ventilators_free: 6,
    blood_units: { 'O-': 5, 'O+': 16, 'A+': 12, 'B+': 13, 'AB+': 5 },
    capabilities: ['Cardiac Cath Lab', 'Level 1 Trauma', 'Respiratory ICU', 'General Emergency'],
    username: 'pateljal',
    display_name: 'Patel Jalandhar Bed Desk',
  },
  {
    id: 'hosp-rajindra-pta',
    name: 'Govt Rajindra Hospital Patiala',
    zone: 'Sangrur Road · Patiala, Punjab',
    lat: 30.3282,
    lng: 76.3853,
    er_load: 28,
    er_capacity: 44,
    icu_free: 6,
    icu_total: 22,
    trauma_free: 5,
    trauma_total: 12,
    general_free: 30,
    general_total: 84,
    maternity_free: 7,
    maternity_total: 18,
    pediatric_free: 6,
    pediatric_total: 16,
    oxygen_cylinders: 56,
    ventilators_free: 6,
    blood_units: { 'O-': 6, 'O+': 18, 'A+': 14, 'B+': 16, 'AB+': 5 },
    capabilities: ['Level 1 Trauma', 'Obstetric & Neonatal ICU', 'General Emergency', 'Burn Stabilization'],
    username: 'rajindrapta',
    display_name: 'Rajindra Patiala ER Desk',
  },
];

const REGIONAL_AMBULANCES_SEED = [
  // Delhi Fleet
  {
    unit_id: 'AMB-14',
    tier: 'ALS',
    zone: 'Karol Bagh · Delhi',
    lat: 28.6519,
    lng: 77.1909,
    status: 'available',
    eta_minutes: 5,
    equipment: ['High-Flow Oxygen', '12-Lead Monitor', 'Automated Suction', 'Stretcher'],
  },
  {
    unit_id: 'AMB-07',
    tier: 'ICU_MOBILE',
    zone: 'Connaught Place · Delhi',
    lat: 28.6315,
    lng: 77.2167,
    status: 'available',
    eta_minutes: 8,
    equipment: ['Transport Ventilator', 'Oxygen Manifold', 'Infusion Pumps', 'Defibrillator'],
  },
  {
    unit_id: 'AMB-22',
    tier: 'BLS',
    zone: 'Patel Nagar · Delhi',
    lat: 28.6478,
    lng: 77.1684,
    status: 'available',
    eta_minutes: 6,
    equipment: ['Portable Oxygen', 'Trauma Dressing Kit', 'Spinal Board', 'AED'],
  },
  {
    unit_id: 'AMB-31',
    tier: 'MATERNAL_NEONATAL',
    zone: 'LNJP Corridor · Delhi',
    lat: 28.6365,
    lng: 77.2320,
    status: 'available',
    eta_minutes: 9,
    equipment: ['Neonatal Incubator', 'Obstetric Transport Kit', 'Oxygen', 'Vital Monitor'],
  },
  {
    unit_id: 'AMB-19',
    tier: 'ALS',
    zone: 'AIIMS Ring Road · Delhi',
    lat: 28.5710,
    lng: 77.2155,
    status: 'available',
    eta_minutes: 7,
    equipment: ['High-Flow Oxygen', 'Cardiac Monitor', 'Trauma Immobilizer', 'Stretcher'],
  },
  {
    unit_id: 'AMB-28',
    tier: 'BLS',
    zone: 'Dwarka Sector 6 · Delhi',
    lat: 28.5940,
    lng: 77.0750,
    status: 'available',
    eta_minutes: 6,
    equipment: ['Portable Oxygen', 'First Aid Kit', 'AED', 'Stretcher'],
  },
  {
    unit_id: 'AMB-DL09',
    tier: 'ALS',
    zone: 'Dwarka Sector 10 · West Delhi',
    lat: 28.5912,
    lng: 77.0565,
    status: 'available',
    eta_minutes: 5,
    equipment: ['High-Flow Oxygen', '12-Lead Cardiac Monitor', 'Defibrillator', 'Stretcher'],
  },
  // Haryana Fleet
  {
    unit_id: 'AMB-HR01',
    tier: 'ALS',
    zone: 'Sector 38 · Gurugram, Haryana',
    lat: 28.4450,
    lng: 77.0480,
    status: 'available',
    eta_minutes: 6,
    equipment: ['High-Flow Oxygen', '12-Lead Monitor', 'Trauma Kit', 'Stretcher'],
  },
  {
    unit_id: 'AMB-HR02',
    tier: 'ICU_MOBILE',
    zone: 'Sector 21A · Faridabad, Haryana',
    lat: 28.4250,
    lng: 77.3050,
    status: 'available',
    eta_minutes: 7,
    equipment: ['Transport Ventilator', 'Oxygen Manifold', 'Defibrillator', 'Syringe Pump'],
  },
  {
    unit_id: 'AMB-HR03',
    tier: 'ALS',
    zone: 'Medical Mor · Rohtak, Haryana',
    lat: 28.8890,
    lng: 76.6120,
    status: 'available',
    eta_minutes: 6,
    equipment: ['High-Flow Oxygen', 'Cardiac Monitor', 'Spinal Board', 'Stretcher'],
  },
  {
    unit_id: 'AMB-HR04',
    tier: 'BLS',
    zone: 'Sector 12 · Karnal, Haryana',
    lat: 29.6857,
    lng: 76.9905,
    status: 'available',
    eta_minutes: 6,
    equipment: ['Portable Oxygen', 'Trauma Dressing Kit', 'AED', 'Stretcher'],
  },
  // Uttar Pradesh Fleet
  {
    unit_id: 'AMB-UP01',
    tier: 'ALS',
    zone: 'Sector 62 · Noida, UP',
    lat: 28.6200,
    lng: 77.3650,
    status: 'available',
    eta_minutes: 5,
    equipment: ['High-Flow Oxygen', '12-Lead Monitor', 'AED', 'Stretcher'],
  },
  {
    unit_id: 'AMB-UP02',
    tier: 'BLS',
    zone: 'Kaushambi · Ghaziabad, UP',
    lat: 28.6455,
    lng: 77.3240,
    status: 'available',
    eta_minutes: 6,
    equipment: ['Portable Oxygen', 'Trauma Kit', 'AED', 'Stretcher'],
  },
  {
    unit_id: 'AMB-UP03',
    tier: 'ICU_MOBILE',
    zone: 'Hazratganj · Lucknow, UP',
    lat: 26.8467,
    lng: 80.9462,
    status: 'available',
    eta_minutes: 7,
    equipment: ['Transport Ventilator', 'Oxygen Manifold', 'Cardiac Monitor', 'Defibrillator'],
  },
  {
    unit_id: 'AMB-UP04',
    tier: 'ALS',
    zone: 'Lanka · Varanasi, UP',
    lat: 25.2800,
    lng: 82.9990,
    status: 'available',
    eta_minutes: 6,
    equipment: ['High-Flow Oxygen', '12-Lead Monitor', 'Trauma Kit', 'Stretcher'],
  },
  {
    unit_id: 'AMB-UP05',
    tier: 'ALS',
    zone: 'Civil Lines · Agra, UP',
    lat: 27.1800,
    lng: 78.0100,
    status: 'available',
    eta_minutes: 7,
    equipment: ['High-Flow Oxygen', 'Cardiac Monitor', 'Spinal Board', 'Stretcher'],
  },
  // Chandigarh Fleet
  {
    unit_id: 'AMB-CH01',
    tier: 'ALS',
    zone: 'Sector 17 · Chandigarh',
    lat: 30.7415,
    lng: 76.7681,
    status: 'available',
    eta_minutes: 5,
    equipment: ['High-Flow Oxygen', '12-Lead Monitor', 'Trauma Immobilizer', 'Stretcher'],
  },
  {
    unit_id: 'AMB-CH02',
    tier: 'ICU_MOBILE',
    zone: 'Sector 32 · Chandigarh',
    lat: 30.7100,
    lng: 76.7800,
    status: 'available',
    eta_minutes: 6,
    equipment: ['Transport Ventilator', 'Oxygen Manifold', 'Infusion Pumps', 'Defibrillator'],
  },
  // Punjab Fleet
  {
    unit_id: 'AMB-PB01',
    tier: 'ALS',
    zone: 'Phase 8 · Mohali, Punjab',
    lat: 30.6980,
    lng: 76.7350,
    status: 'available',
    eta_minutes: 5,
    equipment: ['High-Flow Oxygen', 'Cardiac Monitor', 'AED', 'Stretcher'],
  },
  {
    unit_id: 'AMB-PB02',
    tier: 'ICU_MOBILE',
    zone: 'Civil Lines · Ludhiana, Punjab',
    lat: 30.9100,
    lng: 75.8400,
    status: 'available',
    eta_minutes: 6,
    equipment: ['Transport Ventilator', 'Oxygen Manifold', '12-Lead Monitor', 'Defibrillator'],
  },
  {
    unit_id: 'AMB-PB03',
    tier: 'ALS',
    zone: 'Majitha Road · Amritsar, Punjab',
    lat: 31.6480,
    lng: 74.8820,
    status: 'available',
    eta_minutes: 6,
    equipment: ['High-Flow Oxygen', 'Trauma Kit', '12-Lead Monitor', 'Stretcher'],
  },
  {
    unit_id: 'AMB-PB04',
    tier: 'ALS',
    zone: 'Model Town · Jalandhar, Punjab',
    lat: 31.3120,
    lng: 75.5790,
    status: 'available',
    eta_minutes: 6,
    equipment: ['High-Flow Oxygen', 'Cardiac Monitor', 'Spinal Board', 'Stretcher'],
  },
  {
    unit_id: 'AMB-PB05',
    tier: 'BLS',
    zone: 'Civil Lines · Patiala, Punjab',
    lat: 30.3350,
    lng: 76.3880,
    status: 'available',
    eta_minutes: 6,
    equipment: ['Portable Oxygen', 'Trauma Dressing Kit', 'AED', 'Stretcher'],
  },
];

function syncRegionalNetwork(): void {
  const now = new Date().toISOString();
  const defaultPassHash = hashPassword('vision2026');

  const insertHospIgnore = db.prepare(`
    INSERT OR IGNORE INTO hospitals (
      id, name, zone, lat, lng, er_load, er_capacity,
      icu_free, icu_total, trauma_free, trauma_total,
      general_free, general_total, maternity_free, maternity_total,
      pediatric_free, pediatric_total, oxygen_cylinders, ventilators_free,
      blood_units_json, capabilities_json, updated_at
    ) VALUES (
      @id, @name, @zone, @lat, @lng, @er_load, @er_capacity,
      @icu_free, @icu_total, @trauma_free, @trauma_total,
      @general_free, @general_total, @maternity_free, @maternity_total,
      @pediatric_free, @pediatric_total, @oxygen_cylinders, @ventilators_free,
      @blood_units_json, @capabilities_json, @updated_at
    )
  `);

  const updateZone = db.prepare(`UPDATE hospitals SET zone = ? WHERE id = ?`);

  const insertStaffIgnore = db.prepare(`
    INSERT OR IGNORE INTO hospital_staff (id, hospital_id, username, password_hash, display_name, role)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const h of REGIONAL_HOSPITALS_SEED) {
    insertHospIgnore.run({
      ...h,
      blood_units_json: JSON.stringify(h.blood_units),
      capabilities_json: JSON.stringify(h.capabilities),
      updated_at: now,
    });
    updateZone.run(h.zone, h.id);
    insertStaffIgnore.run(
      `staff-${h.username}`,
      h.id,
      h.username,
      defaultPassHash,
      h.display_name,
      'bed_coordinator'
    );
  }

  const insertAmbIgnore = db.prepare(`
    INSERT OR IGNORE INTO ambulances (
      unit_id, tier, zone, lat, lng, status, assigned_sos_id, target_hospital_id, eta_minutes, equipment_json
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
  `);

  for (const a of REGIONAL_AMBULANCES_SEED) {
    insertAmbIgnore.run(
      a.unit_id,
      a.tier,
      a.zone,
      a.lat,
      a.lng,
      a.status,
      a.eta_minutes,
      JSON.stringify(a.equipment)
    );
  }
}

export function resetToBaseline(): void {
  const now = new Date().toISOString();

  db.exec(`
    DELETE FROM audit_events;
    DELETE FROM supply_transfers;
    DELETE FROM transfers;
    DELETE FROM sos_requests;
    DELETE FROM ambulances;
    DELETE FROM hospital_staff;
    DELETE FROM hospitals;
  `);

  syncRegionalNetwork();

  // Seed one live pending bed request so dashboards immediately show realistic activity
  db.prepare(`
    INSERT INTO sos_requests (
      id, session_id, caller_name, caller_phone, caller_role,
      location_address, access_notes, lat, lng,
      incident_category, priority, consciousness_status, breathing_status,
      patient_count, equipment_needs_json, assigned_unit_id, target_hospital_id,
      bed_request_status, bed_type_requested, status, ai_rationale, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'SOS-1042',
    'SES-SEED1',
    'Rohan Mehra',
    '98110-77412',
    'family_bystander',
    'Block 4B, Karol Bagh, Delhi',
    'Main road corner near metro gate',
    28.6512,
    77.1905,
    'respiratory_support',
    'P1_IMMEDIATE_ALS',
    'awake_responsive',
    'labored_short',
    1,
    JSON.stringify(['Oxygen Support', 'ICU Bed']),
    'AMB-14',
    'hosp-gangaram',
    'pending',
    'icu',
    'dispatched',
    'Matched Sir Ganga Ram Hospital (1.4 km away, 60% ER load, 7 ICU beds open, 52 O2 cylinders).',
    now,
    now
  );

  db.prepare(`UPDATE ambulances SET status = 'dispatched', assigned_sos_id = 'SOS-1042', target_hospital_id = 'hosp-gangaram', eta_minutes = 4 WHERE unit_id = 'AMB-14'`).run();

  logAuditEvent(
    'SYSTEM_INIT',
    'System',
    'North India regional network initialized (35 major hospitals & 22 ambulances across Delhi, Haryana, UP, Chandigarh, and Punjab).'
  );
}

export function seedCitizenUsers(): void {
  const now = new Date().toISOString();
  const citizenPassHash = hashPassword('vanya2026');

  const insertCitizen = db.prepare(`
    INSERT INTO citizen_users (
      id, full_name, phone, phone_normalized, address, password_hash,
      account_type, social_status, volunteer_note, verified_by_hospital_id, verified_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const demoCitizens = [
    {
      id: 'cit-patient-1',
      fullName: 'Neha Gupta',
      phone: '+91 98765-43210',
      address: 'Block 12, Karol Bagh, New Delhi',
      accountType: 'standard',
      socialStatus: 'none',
      volunteerNote: '',
      verifiedBy: null,
      verifiedAt: null,
    },
    {
      id: 'cit-sw-1',
      fullName: 'Aarav Sharma',
      phone: '+91 98114-22011',
      address: 'Pusa Road & Karol Bagh Sector, Delhi',
      accountType: 'social_worker',
      socialStatus: 'verified',
      volunteerNote: 'Vanya Jan Seva · Central Delhi Rapid Responder',
      verifiedBy: 'hosp-gangaram',
      verifiedAt: now,
    },
    {
      id: 'cit-sw-2',
      fullName: 'Priya Nair',
      phone: '+91 98182-77409',
      address: 'Sector 38 & Cyber City, Gurugram, Haryana',
      accountType: 'social_worker',
      socialStatus: 'verified',
      volunteerNote: 'Haryana Red Cross Volunteer · Trauma Escort',
      verifiedBy: 'hosp-medanta-ggn',
      verifiedAt: now,
    },
    {
      id: 'cit-sw-3',
      fullName: 'Harpreet Singh',
      phone: '+91 98140-66320',
      address: 'Sector 17 & Mohali Corridor, Chandigarh / Punjab',
      accountType: 'social_worker',
      socialStatus: 'verified',
      volunteerNote: 'Tricity Emergency Aid · Oxygen & Ambulance Support',
      verifiedBy: 'hosp-pgimer-chd',
      verifiedAt: now,
    },
    {
      id: 'cit-sw-pending',
      fullName: 'Rohan Malhotra',
      phone: '+91 97118-55042',
      address: 'Sector 62, Noida, UP',
      accountType: 'social_worker',
      socialStatus: 'pending',
      volunteerNote: 'Local Resident Welfare Ambulance Coordinator',
      verifiedBy: null,
      verifiedAt: null,
    },
  ];

  for (const c of demoCitizens) {
    insertCitizen.run(
      c.id,
      c.fullName,
      c.phone,
      normalizePhone(c.phone),
      c.address,
      citizenPassHash,
      c.accountType,
      c.socialStatus,
      c.volunteerNote,
      c.verifiedBy,
      c.verifiedAt,
      now
    );
  }
}

export function ensureSeeded(): void {
  initSchema();
  const row = db.prepare(`SELECT COUNT(*) as cnt FROM hospitals`).get() as { cnt: number };
  if (row.cnt === 0) {
    resetToBaseline();
  } else {
    syncRegionalNetwork();
  }
  const citRow = db.prepare(`SELECT COUNT(*) as cnt FROM citizen_users`).get() as { cnt: number };
  if (citRow.cnt === 0) {
    seedCitizenUsers();
  } else {
    // Sync demo citizen credentials & branding from prior seed to Vanya using salted verifyPassword
    const existingCitizens = db
      .prepare(`SELECT id, password_hash FROM citizen_users`)
      .all() as Array<{ id: string; password_hash: string }>;
    const updatePass = db.prepare(`UPDATE citizen_users SET password_hash = ? WHERE id = ?`);
    for (const c of existingCitizens) {
      if (verifyPassword('drishti2026', c.password_hash)) {
        updatePass.run(hashPassword('vanya2026'), c.id);
      }
    }
    db.prepare(
      `UPDATE citizen_users SET volunteer_note = REPLACE(volunteer_note, 'Drishti', 'Vanya') WHERE volunteer_note LIKE '%Drishti%'`
    ).run();
  }
}
