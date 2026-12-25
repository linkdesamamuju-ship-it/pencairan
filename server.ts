import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { WebSocketServer, WebSocket } from 'ws';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import type {
  AppNotification,
  AppNotificationPublic,
  AuthUser,
  ChatChannel,
  ChatMessage,
  DesaPencairan,
  DesaSettings,
  EkinerjaActivityItem,
  EkinerjaResponse,
  JenisPencairan,
  KabanDelegationPublic,
  LocalAccountPublic,
  MasterDesa,
  MasterDesaMismatchItem,
  MasterDesaMissingItem,
  MasterDesaSyncPreview,
  NotificationCategory,
  RekapDesaItem,
  RiwayatAudit,
  RolePresenceMap,
  StatistikSummary,
  StatusPengajuan,
  TahapPencairan,
  UserRole,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const OWNER_ADMIN_EMAIL = 'linkdesamamuju@gmail.com';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function buildAdminEmails(): Set<string> {
  const allowed = new Set<string>([OWNER_ADMIN_EMAIL]);
  const raw = process.env.ADMIN_EMAIL || '';
  for (const part of raw.split(',')) {
    const cleaned = part.trim().replace(/^["']|["']$/g, '').toLowerCase();
    if (cleaned && EMAIL_REGEX.test(cleaned)) {
      allowed.add(cleaned);
    }
  }
  return allowed;
}

const ADMIN_EMAILS = buildAdminEmails();

function isAllowedAdminEmail(email: string): boolean {
  return ADMIN_EMAILS.has(email.trim().toLowerCase());
}
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 jam
const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const STORE_PATH = path.join(DATA_DIR, 'bpkad_store.json');

// Initialize Firebase Admin ONLY for verifyIdToken (zero IAM required)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

// Shared Gemini client (server-side only)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface UserProfileExtra {
  display_name?: string;
  nip: string;
  jabatan: string;
  instansi: string;
  no_hp: string;
  updated_at?: string;
}

interface LocalAccountRecord {
  id: string;
  username: string;
  display_name: string;
  nip?: string;
  jabatan?: string;
  instansi?: string;
  no_hp?: string;
  linked_google_email?: string;
  profile_completed?: boolean;
  must_change_password?: boolean;
  role: 'pmd' | 'kaban' | 'pptk';
  password_salt: string;
  password_hash: string;
  created_at: string;
  updated_at: string;
}

interface KabanDelegationRecord {
  id: string;
  username: string;
  display_name: string;
  nip?: string;
  jabatan?: string;
  instansi?: string;
  no_hp?: string;
  google_email?: string;
  profile_completed?: boolean;
  must_change_password?: boolean;
  note?: string;
  expires_at?: string;
  delegated_by_name: string;
  password_salt: string;
  password_hash: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

interface LocalSessionRecord {
  id: string;
  account_id: string;
  is_delegate?: boolean;
  token_hash: string;
  expires_at: string;
  created_at: string;
}

interface StoreShape {
  desa_pencairan_2027: DesaPencairan[];
  master_desa_2027: MasterDesa[];
  desa_settings_2027: DesaSettings;
  local_accounts: LocalAccountRecord[];
  local_sessions: LocalSessionRecord[];
  kaban_delegation: KabanDelegationRecord | null;
  admin_profiles: Record<string, UserProfileExtra>;
  riwayat: RiwayatAudit[];
  notifications: AppNotification[];
  chat_messages: ChatMessage[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function defaultSettings(): DesaSettings {
  return {
    id: 'default',
    drive_account_email: '',
    drive_folder_name: 'Pencairan Desa 2027 - BPKAD Mamuju',
    drive_folder_id: '',
    share_read_only_with_link: true,
    updated_by: 'system',
    updated_at: nowIso(),
  };
}

function createEmptyStore(): StoreShape {
  return {
    desa_pencairan_2027: [],
    master_desa_2027: [],
    desa_settings_2027: defaultSettings(),
    local_accounts: [],
    local_sessions: [],
    kaban_delegation: null,
    admin_profiles: {},
    riwayat: [],
    notifications: [],
    chat_messages: [],
  };
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore(): StoreShape {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createEmptyStore();
    saveStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    return {
      desa_pencairan_2027: Array.isArray(parsed.desa_pencairan_2027)
        ? parsed.desa_pencairan_2027
        : [],
      master_desa_2027: Array.isArray(parsed.master_desa_2027)
        ? parsed.master_desa_2027
        : [],
      desa_settings_2027: parsed.desa_settings_2027?.id === 'default'
        ? {
            ...defaultSettings(),
            ...parsed.desa_settings_2027,
          }
        : defaultSettings(),
      local_accounts: Array.isArray(parsed.local_accounts)
        ? parsed.local_accounts
        : [],
      local_sessions: Array.isArray(parsed.local_sessions)
        ? parsed.local_sessions
        : [],
      kaban_delegation:
        parsed.kaban_delegation && typeof parsed.kaban_delegation === 'object'
          ? (parsed.kaban_delegation as KabanDelegationRecord)
          : null,
      admin_profiles:
        parsed.admin_profiles && typeof parsed.admin_profiles === 'object'
          ? (parsed.admin_profiles as Record<string, UserProfileExtra>)
          : {},
      riwayat: Array.isArray(parsed.riwayat)
        ? (parsed.riwayat as RiwayatAudit[]).filter((r) => r && r.peran !== 'admin')
        : [],
      notifications: Array.isArray(parsed.notifications)
        ? (parsed.notifications as AppNotification[]).slice(0, 1000)
        : [],
      chat_messages: Array.isArray(parsed.chat_messages)
        ? (parsed.chat_messages as ChatMessage[]).slice(-2000)
        : [],
    };
  } catch (err) {
    console.error('Failed to read store file, initializing clean store:', err);
    return createEmptyStore();
  }
}

function saveStore(data: StoreShape) {
  ensureDataDir();
  const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

let store: StoreShape = loadStore();

function pruneExpiredSessions() {
  const now = Date.now();
  const before = store.local_sessions.length;
  store.local_sessions = store.local_sessions.filter(
    (s) => new Date(s.expires_at).getTime() > now
  );
  if (store.local_sessions.length !== before) {
    saveStore(store);
  }
}

// Crypto helpers
function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

function generateReadablePassword(length = 10): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += PASSWORD_ALPHABET[crypto.randomInt(0, PASSWORD_ALPHABET.length)];
  }
  return out;
}

const DEFAULT_ROLE_DISPLAY: Record<'pmd' | 'kaban' | 'pptk', string> = {
  pmd: 'Operator PMD',
  kaban: 'Kepala Badan BPKAD',
  pptk: 'PPTK BPKAD',
};

function isDelegationExpired(del: KabanDelegationRecord | null): boolean {
  if (!del || !del.active) return true;
  if (!del.expires_at) return false;
  const raw = del.expires_at.trim();
  if (!raw) return false;
  const endMs = raw.length === 10
    ? new Date(`${raw}T23:59:59.999Z`).getTime()
    : new Date(raw).getTime();
  if (Number.isNaN(endMs)) return false;
  return Date.now() > endMs;
}

function findActiveKabanDelegation(): KabanDelegationRecord | null {
  const del = store.kaban_delegation;
  if (!del || !del.active) return null;
  if (isDelegationExpired(del)) return null;
  return del;
}

function isProfileCompleteForRecord(rec: {
  profile_completed?: boolean;
  display_name?: string;
  nip?: string;
  jabatan?: string;
}): boolean {
  if (typeof rec.profile_completed === 'boolean') return rec.profile_completed;
  return Boolean((rec.display_name || '').trim() && (rec.nip || '').trim() && (rec.jabatan || '').trim());
}

function isGoogleEmailInUse(
  emailLower: string,
  exclude?: { accountId?: string; delegationId?: string }
): string | null {
  if (isAllowedAdminEmail(emailLower)) {
    return 'Email Google ini terdaftar sebagai Admin Utama dan tidak dapat ditautkan ke peran lain.';
  }
  const matchedAcc = store.local_accounts.find(
    (a) =>
      a.id !== exclude?.accountId &&
      (a.linked_google_email || '').trim().toLowerCase() === emailLower
  );
  if (matchedAcc) {
    return `Email Google ini sudah ditautkan ke akun "${matchedAcc.username}" (${DEFAULT_ROLE_DISPLAY[matchedAcc.role]}).`;
  }
  const activeDel = findActiveKabanDelegation();
  if (
    activeDel &&
    activeDel.id !== exclude?.delegationId &&
    (activeDel.google_email || '').trim().toLowerCase() === emailLower
  ) {
    return `Email Google ini sudah ditautkan ke delegasi Plh. Kepala Badan ("${activeDel.username}").`;
  }
  return null;
}

function toLocalAccountPublic(a: LocalAccountRecord): LocalAccountPublic {
  return {
    id: a.id,
    username: a.username,
    display_name: a.display_name,
    nip: a.nip || '',
    jabatan: a.jabatan || '',
    instansi: a.instansi || '',
    no_hp: a.no_hp || '',
    linked_google_email: a.linked_google_email || '',
    profile_completed: isProfileCompleteForRecord(a),
    must_change_password: Boolean(a.must_change_password),
    role: a.role,
    created_at: a.created_at,
    updated_at: a.updated_at,
  };
}

function toKabanDelegationPublic(d: KabanDelegationRecord): KabanDelegationPublic {
  return {
    id: d.id,
    username: d.username,
    display_name: d.display_name,
    nip: d.nip || '',
    jabatan: d.jabatan || '',
    instansi: d.instansi || '',
    no_hp: d.no_hp || '',
    google_email: d.google_email || '',
    profile_completed: isProfileCompleteForRecord(d),
    note: d.note || '',
    expires_at: d.expires_at || '',
    delegated_by_name: d.delegated_by_name,
    active: d.active && !isDelegationExpired(d),
    created_at: d.created_at,
    updated_at: d.updated_at,
  };
}

function slugDesaId(namaDesa: string): string {
  const normalized = namaDesa
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  const shortHash = crypto
    .createHash('sha256')
    .update(namaDesa.toUpperCase())
    .digest('hex')
    .slice(0, 8);
  return `desa_${normalized || 'item'}_${shortHash}`;
}

function cleanVillageName(raw: string): string {
  return raw
    .trim()
    .replace(/^(desa|kelurahan|kel\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function cleanKecamatanName(raw: string): string {
  return raw
    .trim()
    .replace(/^(kecamatan|kec\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function isValidHttpsUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function safeActorDisplay(user: AuthUser): string {
  const candidate = (user.displayName || '').trim();
  const base =
    candidate && !EMAIL_REGEX.test(candidate)
      ? candidate
      : user.role === 'admin'
        ? 'Admin Utama BPKAD'
        : user.username;
  if (user.is_delegate && !base.toLowerCase().includes('plh.')) {
    return `${base} (Plh. Kepala Badan)`;
  }
  return base;
}

function appendAudit(
  aksi: string,
  entitas: string,
  entitas_id: string,
  deskripsi: string,
  user: AuthUser
): RiwayatAudit {
  const entry: RiwayatAudit = {
    id: generateId('log'),
    aksi,
    entitas,
    entitas_id,
    deskripsi,
    pelaku: safeActorDisplay(user),
    pelaku_id: user.id,
    pelaku_username: user.username,
    peran: user.role,
    created_at: nowIso(),
  };
  if (user.role !== 'admin') {
    store.riwayat.unshift(entry);
    if (store.riwayat.length > 5000) {
      store.riwayat = store.riwayat.slice(0, 5000);
    }
  }
  return entry;
}

function matchesAuthUser(
  user: AuthUser,
  pelakuId?: string,
  pelakuUsername?: string,
  pelakuName?: string
): boolean {
  // When pelakuId is recorded on an audit entry, match STRICTLY by account ID
  // so that rotating an account ID on official handover (pergantian pejabat)
  // permanently isolates the old official's history & e-Kinerja.
  if (pelakuId && pelakuId.trim()) {
    return pelakuId.trim() === user.id;
  }
  const userLower = user.username.trim().toLowerCase();
  const dispLower = (user.displayName || '').trim().toLowerCase();
  const genericLabels = new Set([
    'operator pmd',
    'kepala badan bpkad',
    'pptk bpkad',
    'plh. kepala badan',
    'admin utama bpkad',
  ]);
  if (pelakuUsername && pelakuUsername.trim().toLowerCase() === userLower) return true;
  if (pelakuName) {
    const pn = pelakuName.trim().toLowerCase();
    if (pn === userLower) return true;
    if (dispLower && !genericLabels.has(dispLower) && pn === dispLower) return true;
    if (user.is_delegate) {
      const delegateDisplay = safeActorDisplay(user).trim().toLowerCase();
      if (pn === delegateDisplay) return true;
    }
  }
  return false;
}

function mapAuditLabel(aksi: string): {
  kategori: EkinerjaActivityItem['kategori'];
  label: string;
} {
  switch (aksi) {
    case 'PENGAJUAN_BARU':
      return { kategori: 'PENGAJUAN', label: 'Pengajuan Baru' };
    case 'SETUJU_KABAN':
      return { kategori: 'PERSETUJUAN', label: 'Persetujuan Kaban' };
    case 'VERIFIKASI_PPTK':
      return { kategori: 'VERIFIKASI', label: 'Verifikasi PPTK' };
    case 'TOLAK_KABAN':
      return { kategori: 'PENOLAKAN', label: 'Penolakan Kaban' };
    case 'TOLAK_PPTK':
      return { kategori: 'PENOLAKAN', label: 'Penolakan PPTK' };
    case 'HAPUS_PENGAJUAN':
      return { kategori: 'HAPUS', label: 'Hapus Pengajuan' };
    case 'IMPORT_MASTER_DESA':
      return { kategori: 'LAINNYA', label: 'Impor Master Desa' };
    case 'AUTO_MASTER_DESA':
      return { kategori: 'LAINNYA', label: 'Tambah Otomatis Master Desa' };
    case 'PERBARUI_MASTER_DESA':
      return { kategori: 'LAINNYA', label: 'Perbarui Master Desa' };
    case 'HAPUS_MASTER_DESA':
      return { kategori: 'HAPUS', label: 'Hapus Master Desa' };
    case 'UPDATE_PENGATURAN_DRIVE':
      return { kategori: 'LAINNYA', label: 'Pengaturan Drive' };
    case 'BUAT_AKUN_LOKAL':
      return { kategori: 'LAINNYA', label: 'Buat Akun Lokal' };
    case 'RESET_SANDI_AKUN':
      return { kategori: 'LAINNYA', label: 'Reset Sandi Akun' };
    case 'HAPUS_AKUN_LOKAL':
      return { kategori: 'HAPUS', label: 'Hapus Akun Lokal' };
    case 'UPDATE_PROFIL':
      return { kategori: 'LAINNYA', label: 'Perbarui Profil' };
    case 'GANTI_SANDI_MANDIRI':
      return { kategori: 'LAINNYA', label: 'Ubah Kata Sandi' };
    case 'TAUTKAN_GOOGLE':
      return { kategori: 'LAINNYA', label: 'Tautkan Akun Google' };
    case 'RESET_GOOGLE_AKUN':
      return { kategori: 'LAINNYA', label: 'Reset Akun Google' };
    case 'BUAT_DELEGASI_KABAN':
      return { kategori: 'LAINNYA', label: 'Buat Delegasi Kaban' };
    case 'CABUT_DELEGASI_KABAN':
      return { kategori: 'LAINNYA', label: 'Cabut Delegasi Kaban' };
    default:
      return {
        kategori: 'LAINNYA',
        label: aksi.replace(/_/g, ' '),
      };
  }
}

// Simple rate limiter for local login endpoint
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || rec.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (rec.count >= 20) return false;
  rec.count += 1;
  return true;
}

// Auth types & middleware
interface AuthedRequest extends Request {
  authUser?: AuthUser;
  authToken?: string;
}

function buildLocalAuthUser(account: LocalAccountRecord): AuthUser {
  return {
    id: account.id,
    username: account.username,
    displayName: account.display_name,
    linked_google_email: account.linked_google_email || '',
    profile_completed: isProfileCompleteForRecord(account),
    must_change_password: Boolean(account.must_change_password),
    nip: account.nip || '',
    jabatan: account.jabatan || '',
    instansi: account.instansi || '',
    no_hp: account.no_hp || '',
    role: account.role,
    authProvider: 'local',
  };
}

function buildDelegateAuthUser(del: KabanDelegationRecord): AuthUser {
  return {
    id: del.id,
    username: del.username,
    displayName: del.display_name,
    linked_google_email: del.google_email || '',
    profile_completed: isProfileCompleteForRecord(del),
    must_change_password: Boolean(del.must_change_password),
    is_delegate: true,
    delegated_by_name: del.delegated_by_name,
    delegate_expires_at: del.expires_at || '',
    nip: del.nip || '',
    jabatan: del.jabatan || '',
    instansi: del.instansi || '',
    no_hp: del.no_hp || '',
    role: 'kaban',
    authProvider: 'local',
  };
}

function buildGoogleAdminAuthUser(uid: string, email: string, fallbackName?: string): AuthUser {
  const key = email.trim().toLowerCase();
  const profile = store.admin_profiles[key];
  return {
    id: uid,
    username: key,
    displayName: profile?.display_name || fallbackName || 'Admin Utama BPKAD',
    email: key,
    profile_completed: true,
    nip: profile?.nip || '',
    jabatan: profile?.jabatan || '',
    instansi: profile?.instansi || 'BPKAD Kabupaten Mamuju',
    no_hp: profile?.no_hp || '',
    role: 'admin',
    authProvider: 'google',
  };
}

async function resolveAuthUser(authHeader: string | undefined): Promise<{
  user: AuthUser;
  rawToken: string;
} | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken) return null;

  // 1) Local session token (prefixed with "local_")
  if (rawToken.startsWith('local_')) {
    pruneExpiredSessions();
    const digest = hashToken(rawToken);
    const session = store.local_sessions.find((s) => s.token_hash === digest);
    if (!session) return null;
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      store.local_sessions = store.local_sessions.filter((s) => s.id !== session.id);
      saveStore(store);
      return null;
    }
    if (session.is_delegate) {
      const del = findActiveKabanDelegation();
      if (!del || del.id !== session.account_id) return null;
      return {
        rawToken,
        user: buildDelegateAuthUser(del),
      };
    }
    const account = store.local_accounts.find((a) => a.id === session.account_id);
    if (!account) return null;
    return {
      rawToken,
      user: buildLocalAuthUser(account),
    };
  }

  // 2) Firebase Google ID token (cryptographic verification, zero IAM)
  try {
    const decoded = await adminAuth.verifyIdToken(rawToken);
    const email = (decoded.email || '').trim().toLowerCase();
    if (!email || decoded.email_verified !== true) {
      return null;
    }
    if (!isAllowedAdminEmail(email)) {
      return null;
    }
    return {
      rawToken,
      user: buildGoogleAdminAuthUser(decoded.uid, email, decoded.name),
    };
  } catch {
    return null;
  }
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const resolved = await resolveAuthUser(req.headers.authorization);
    if (!resolved) {
      res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' });
      return;
    }
    req.authUser = resolved.user;
    req.authToken = resolved.rawToken;

    // Enforce forced password update on all state-changing routes after Admin reset
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    const allowedWhileMustChange =
      req.path === '/api/auth/logout' ||
      req.path === '/api/profile/change-password';
    if (
      resolved.user.authProvider === 'local' &&
      resolved.user.must_change_password &&
      isMutation &&
      !allowedWhileMustChange
    ) {
      res.status(403).json({
        error: 'Anda wajib memperbarui kata sandi terlebih dahulu setelah reset password.',
      });
      return;
    }

    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(401).json({ error: 'Autentikasi gagal.' });
  }
}

// ============================================================
// Real-time WebSocket Hub, Notifications, and Private/Public Chat
// ============================================================
interface ConnectedClient {
  ws: WebSocket;
  user: AuthUser;
}

const wsClients = new Set<ConnectedClient>();
const chatRateLimits = new Map<string, { count: number; resetAt: number }>();

function checkChatRateLimit(userId: string): boolean {
  const now = Date.now();
  const rec = chatRateLimits.get(userId);
  if (!rec || rec.resetAt < now) {
    chatRateLimits.set(userId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (rec.count >= 25) return false;
  rec.count += 1;
  return true;
}

function getPresenceMap(): RolePresenceMap {
  const counts: RolePresenceMap = { admin: 0, pmd: 0, kaban: 0, pptk: 0 };
  const seen = new Set<string>();
  for (const client of wsClients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    const key = `${client.user.role}:${client.user.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    counts[client.user.role] += 1;
  }
  return counts;
}

function safeSendWs(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore send errors on closing sockets
    }
  }
}

function broadcastPresence() {
  const presence = getPresenceMap();
  for (const client of wsClients) {
    safeSendWs(client.ws, { type: 'presence:update', presence });
  }
}

function isNotificationForUser(user: AuthUser, n: AppNotification): boolean {
  if (n.exclude_user_id && n.exclude_user_id === user.id) return false;
  if (n.recipient_id) return n.recipient_id === user.id;
  if (n.recipient_role === 'all') return true;
  return n.recipient_role === user.role;
}

function toNotificationPublic(user: AuthUser, n: AppNotification): AppNotificationPublic {
  return {
    id: n.id,
    title: n.title,
    message: n.message,
    category: n.category,
    target_tab: n.target_tab,
    read: n.read_by.includes(user.id),
    created_at: n.created_at,
  };
}

function createAndBroadcastNotification(params: {
  recipient_id?: string;
  recipient_role?: UserRole | 'all';
  exclude_user_id?: string;
  title: string;
  message: string;
  category: NotificationCategory;
  target_tab?: string;
}): AppNotification {
  const notif: AppNotification = {
    id: generateId('ntf'),
    recipient_id: params.recipient_id,
    recipient_role: params.recipient_role,
    exclude_user_id: params.exclude_user_id,
    title: params.title.slice(0, 140),
    message: params.message.slice(0, 400),
    category: params.category,
    target_tab: params.target_tab,
    read_by: [],
    created_at: nowIso(),
  };
  store.notifications.unshift(notif);
  if (store.notifications.length > 1000) {
    store.notifications = store.notifications.slice(0, 1000);
  }
  for (const client of wsClients) {
    if (isNotificationForUser(client.user, notif)) {
      safeSendWs(client.ws, {
        type: 'notification:new',
        notification: toNotificationPublic(client.user, notif),
      });
    }
  }
  return notif;
}

function canUserReadChat(user: AuthUser, msg: ChatMessage): boolean {
  if (msg.visibility === 'public') return true;
  return user.role === msg.sender_role || user.role === msg.recipient_role;
}

function chatChannelMatches(
  userRole: UserRole,
  channel: ChatChannel,
  msg: ChatMessage
): boolean {
  if (channel === 'public') {
    return msg.visibility === 'public';
  }
  if (msg.visibility !== 'private') return false;
  return (
    (msg.sender_role === userRole && msg.recipient_role === channel) ||
    (msg.sender_role === channel && msg.recipient_role === userRole)
  );
}

function computeUnreadChatByChannel(user: AuthUser): Record<ChatChannel, number> {
  const unread: Record<ChatChannel, number> = {
    public: 0,
    admin: 0,
    pmd: 0,
    kaban: 0,
    pptk: 0,
  };
  for (const msg of store.chat_messages) {
    if (!canUserReadChat(user, msg)) continue;
    if (msg.sender_role === user.role) continue;
    if (msg.read_by_roles.includes(user.role)) continue;
    if (msg.visibility === 'public') {
      unread.public += 1;
    } else {
      const otherRole = msg.sender_role;
      unread[otherRole] += 1;
    }
  }
  return unread;
}

function broadcastChatMessage(msg: ChatMessage) {
  for (const client of wsClients) {
    if (canUserReadChat(client.user, msg)) {
      safeSendWs(client.ws, {
        type: 'chat:new',
        message: msg,
        unread_by_channel: computeUnreadChatByChannel(client.user),
      });
    }
  }
}

function attachWebSocketServer(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let authedClient: ConnectedClient | null = null;
    const authTimer = setTimeout(() => {
      if (!authedClient) {
        try {
          ws.close(1008, 'Autentikasi diperlukan.');
        } catch {
          // ignore
        }
      }
    }, 10_000);

    ws.on('message', async (raw) => {
      let data: unknown;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!data || typeof data !== 'object') return;
      const msg = data as Record<string, unknown>;

      if (msg.type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token.trim() : '';
        if (!token) {
          ws.close(1008, 'Token tidak ditemukan.');
          return;
        }
        const resolved = await resolveAuthUser(`Bearer ${token}`);
        if (!resolved) {
          ws.close(1008, 'Token tidak valid.');
          return;
        }
        clearTimeout(authTimer);
        if (authedClient) {
          wsClients.delete(authedClient);
        }
        authedClient = { ws, user: resolved.user };
        wsClients.add(authedClient);
        safeSendWs(ws, {
          type: 'auth:ok',
          presence: getPresenceMap(),
          unread_by_channel: computeUnreadChatByChannel(resolved.user),
        });
        broadcastPresence();
        return;
      }

      if (!authedClient) return;

      if (msg.type === 'ping') {
        safeSendWs(ws, { type: 'pong' });
      }
    });

    const cleanup = () => {
      clearTimeout(authTimer);
      if (authedClient) {
        wsClients.delete(authedClient);
        authedClient = null;
        broadcastPresence();
      }
    };
    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });
}

function requireRoles(allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !allowed.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
}

// Validation schemas
const loginSchema = z.object({
  username: z.string().trim().min(2).max(60),
  password: z.string().min(1).max(128),
});

const createPengajuanSchema = z.object({
  nama_desa: z.string().trim().min(2).max(150),
  kecamatan: z.string().trim().max(150).optional().default(''),
  jenis_pencairan: z.enum(['ADD', 'DD', 'SILTAP', 'BLT', 'BHP']),
  tahap_pencairan: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  nilai_pencairan: z.number().finite().positive().max(1_000_000_000_000),
  catatan: z.string().trim().max(2000).optional().default(''),
  dokumen_pdf: z
    .string()
    .trim()
    .min(8)
    .max(2048)
    .refine(isValidHttpsUrl, 'Tautan PDF harus diawali https:// yang valid.'),
});

const extractPdfSchema = z.object({
  pdf_base64: z.string().min(16).max(8_000_000),
  file_name: z.string().trim().max(255).optional().default('dokumen.pdf'),
});

const decisionSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  note: z.string().trim().max(1500).optional().default(''),
});

const bulkDesaSchema = z.object({
  items: z
    .array(
      z.object({
        nama_desa: z.string().trim().min(1).max(150),
        kecamatan: z.string().trim().max(150).optional().default(''),
      })
    )
    .min(1)
    .max(1000),
});

const settingsSchema = z.object({
  drive_account_email: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Format email tidak valid.'),
  drive_folder_name: z.string().trim().min(1).max(200),
  drive_folder_id: z.string().trim().max(200),
  share_read_only_with_link: z.boolean(),
});

const createAccountSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.'),
  role: z.enum(['pmd', 'kaban', 'pptk']),
});

const resetGoogleSchema = z.object({
  replace_official: z.boolean().optional().default(true),
});

const linkGoogleSchema = z.object({
  id_token: z.string().min(20).max(8000),
});

const createDelegationSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.'),
  google_email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .default('')
    .refine((v) => v === '' || EMAIL_REGEX.test(v), 'Format email Google tidak valid.'),
  expires_at: z.string().trim().max(40).optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
});

const updateProfileSchema = z.object({
  display_name: z.string().trim().min(2).max(100),
  nip: z.string().trim().max(40).optional().default(''),
  jabatan: z.string().trim().max(100).optional().default(''),
  instansi: z.string().trim().max(150).optional().default(''),
  no_hp: z.string().trim().max(30).optional().default(''),
});

const changeOwnPasswordSchema = z.object({
  current_password: z.string().min(1).max(128),
  new_password: z.string().min(6).max(128),
});

const chatSendSchema = z.object({
  recipient_role: z.enum(['admin', 'pmd', 'kaban', 'pptk', 'all']),
  visibility: z.enum(['private', 'public']),
  text: z.string().trim().min(1, 'Pesan tidak boleh kosong.').max(2000, 'Pesan maksimal 2.000 karakter.'),
});

const chatReadSchema = z.object({
  channel: z.enum(['public', 'admin', 'pmd', 'kaban', 'pptk']),
});

const restoreSchema = z.object({
  desa_pencairan_2027: z.array(z.any()).optional(),
  master_desa_2027: z.array(z.any()).optional(),
  desa_settings_2027: z.any().optional(),
  riwayat: z.array(z.any()).optional(),
  force: z.boolean().optional(),
});

function buildApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.disable('x-powered-by');

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, tahun: 2027 });
  });

  // Unified Google Sign-In Verification (Admin Utama, linked local account, or active Kaban delegate)
  app.post('/api/auth/google', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token Google tidak ditemukan.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      const email = (decoded.email || '').trim().toLowerCase();
      if (!email || decoded.email_verified !== true) {
        res.status(403).json({ error: 'Email Google belum terverifikasi.' });
        return;
      }

      // 1) Admin Utama (keeps Firebase ID token auth)
      if (isAllowedAdminEmail(email)) {
        const user = buildGoogleAdminAuthUser(decoded.uid, email, decoded.name);
        res.json({ user });
        return;
      }

      // 2) Local account linked to this Google email
      const linkedAcc = store.local_accounts.find(
        (a) => (a.linked_google_email || '').trim().toLowerCase() === email
      );
      if (linkedAcc) {
        pruneExpiredSessions();
        const rawToken = `local_${crypto.randomBytes(32).toString('hex')}`;
        const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
        store.local_sessions.push({
          id: generateId('ses'),
          account_id: linkedAcc.id,
          token_hash: hashToken(rawToken),
          expires_at: expiresAt,
          created_at: nowIso(),
        });
        saveStore(store);
        res.json({ token: rawToken, user: buildLocalAuthUser(linkedAcc), expiresAt });
        return;
      }

      // 3) Active Kaban delegate linked to this Google email
      const activeDel = findActiveKabanDelegation();
      if (activeDel && (activeDel.google_email || '').trim().toLowerCase() === email) {
        pruneExpiredSessions();
        const rawToken = `local_${crypto.randomBytes(32).toString('hex')}`;
        const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
        store.local_sessions.push({
          id: generateId('ses'),
          account_id: activeDel.id,
          is_delegate: true,
          token_hash: hashToken(rawToken),
          expires_at: expiresAt,
          created_at: nowIso(),
        });
        saveStore(store);
        res.json({ token: rawToken, user: buildDelegateAuthUser(activeDel), expiresAt });
        return;
      }

      res.status(403).json({
        error:
          'Akun Google ini belum ditautkan ke akun sistem. Silakan masuk dengan username dan kata sandi terlebih dahulu, lalu hubungkan akun Google dari menu Profil.',
      });
    } catch (err) {
      console.error('Google token verify failed:', err);
      res.status(401).json({ error: 'Verifikasi token Google gagal.' });
    }
  });

  // Local Account & Active Kaban Delegate Login
  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Coba lagi dalam 1 menit.' });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
      return;
    }

    const usernameLower = parsed.data.username.toLowerCase();
    const account = store.local_accounts.find(
      (a) => a.username.toLowerCase() === usernameLower
    );

    if (account) {
      if (!verifyPassword(parsed.data.password, account.password_salt, account.password_hash)) {
        res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
        return;
      }
      pruneExpiredSessions();
      const rawToken = `local_${crypto.randomBytes(32).toString('hex')}`;
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
      store.local_sessions.push({
        id: generateId('ses'),
        account_id: account.id,
        token_hash: hashToken(rawToken),
        expires_at: expiresAt,
        created_at: nowIso(),
      });
      saveStore(store);
      res.json({ token: rawToken, user: buildLocalAuthUser(account), expiresAt });
      return;
    }

    // Check active Kaban delegation
    const del = store.kaban_delegation;
    if (del && del.username.toLowerCase() === usernameLower) {
      if (!del.active || isDelegationExpired(del)) {
        res.status(403).json({
          error: 'Akun delegasi Plh. Kepala Badan sudah tidak aktif atau telah melewati masa berlaku.',
        });
        return;
      }
      if (!verifyPassword(parsed.data.password, del.password_salt, del.password_hash)) {
        res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
        return;
      }
      pruneExpiredSessions();
      const rawToken = `local_${crypto.randomBytes(32).toString('hex')}`;
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
      store.local_sessions.push({
        id: generateId('ses'),
        account_id: del.id,
        is_delegate: true,
        token_hash: hashToken(rawToken),
        expires_at: expiresAt,
        created_at: nowIso(),
      });
      saveStore(store);
      res.json({ token: rawToken, user: buildDelegateAuthUser(del), expiresAt });
      return;
    }

    res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
  });

  // Logout (revoke local session if applicable)
  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.authToken && req.authToken.startsWith('local_')) {
      const digest = hashToken(req.authToken);
      store.local_sessions = store.local_sessions.filter((s) => s.token_hash !== digest);
      saveStore(store);
    }
    res.json({ ok: true });
  });

  // Current user profile
  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.get('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // Update own profile ONLY (never accepts role, id, or username from client)
  app.put('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data profil tidak valid.' });
      return;
    }

    const authUser = req.authUser!;
    const now = nowIso();
    let updatedUser: AuthUser;

    if (authUser.authProvider === 'local') {
      if (!parsed.data.nip.trim() || !parsed.data.jabatan.trim()) {
        res.status(400).json({
          error: 'Nama lengkap, NIP, dan Jabatan wajib diisi oleh pemilik akun.',
        });
        return;
      }

      if (authUser.is_delegate) {
        const del = findActiveKabanDelegation();
        if (!del || del.id !== authUser.id) {
          res.status(404).json({ error: 'Akun delegasi tidak ditemukan atau sudah berakhir.' });
          return;
        }
        del.display_name = parsed.data.display_name;
        del.nip = parsed.data.nip;
        del.jabatan = parsed.data.jabatan;
        del.instansi = parsed.data.instansi;
        del.no_hp = parsed.data.no_hp;
        del.profile_completed = true;
        del.updated_at = now;
        updatedUser = buildDelegateAuthUser(del);
      } else {
        const acc = store.local_accounts.find((a) => a.id === authUser.id);
        if (!acc) {
          res.status(404).json({ error: 'Akun tidak ditemukan.' });
          return;
        }
        acc.display_name = parsed.data.display_name;
        acc.nip = parsed.data.nip;
        acc.jabatan = parsed.data.jabatan;
        acc.instansi = parsed.data.instansi;
        acc.no_hp = parsed.data.no_hp;
        acc.profile_completed = true;
        acc.updated_at = now;
        updatedUser = buildLocalAuthUser(acc);
      }
    } else {
      const emailKey = (authUser.email || authUser.username).trim().toLowerCase();
      store.admin_profiles[emailKey] = {
        display_name: parsed.data.display_name,
        nip: parsed.data.nip,
        jabatan: parsed.data.jabatan,
        instansi: parsed.data.instansi,
        no_hp: parsed.data.no_hp,
        updated_at: now,
      };
      updatedUser = buildGoogleAdminAuthUser(authUser.id, emailKey, parsed.data.display_name);
    }

    const log = appendAudit(
      'UPDATE_PROFIL',
      'user_profile',
      updatedUser.id,
      `Memperbarui profil akun "${updatedUser.username}" (${updatedUser.displayName}${updatedUser.jabatan ? `, ${updatedUser.jabatan}` : ''}).`,
      updatedUser
    );
    saveStore(store);
    res.json({ user: updatedUser, log });
  });

  // Link Google account to current local/delegate account for easier sign-in
  app.post('/api/profile/link-google', requireAuth, async (req: AuthedRequest, res) => {
    const authUser = req.authUser!;
    if (authUser.authProvider !== 'local') {
      res.status(400).json({ error: 'Penautan Google hanya berlaku untuk akun lokal dan delegasi.' });
      return;
    }

    const parsed = linkGoogleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Token Google tidak valid.' });
      return;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(parsed.data.id_token);
      const email = (decoded.email || '').trim().toLowerCase();
      if (!email || decoded.email_verified !== true) {
        res.status(403).json({ error: 'Email Google belum terverifikasi.' });
        return;
      }

      if (authUser.is_delegate) {
        const del = findActiveKabanDelegation();
        if (!del || del.id !== authUser.id) {
          res.status(404).json({ error: 'Akun delegasi tidak ditemukan atau sudah berakhir.' });
          return;
        }
        const conflict = isGoogleEmailInUse(email, { delegationId: del.id });
        if (conflict) {
          res.status(409).json({ error: conflict });
          return;
        }
        del.google_email = email;
        del.updated_at = nowIso();
        const updatedUser = buildDelegateAuthUser(del);
        const log = appendAudit(
          'TAUTKAN_GOOGLE',
          'user_profile',
          del.id,
          `Menautkan akun Google ke delegasi Plh. Kepala Badan "${del.username}".`,
          updatedUser
        );
        saveStore(store);
        res.json({ user: updatedUser, log });
        return;
      }

      const acc = store.local_accounts.find((a) => a.id === authUser.id);
      if (!acc) {
        res.status(404).json({ error: 'Akun tidak ditemukan.' });
        return;
      }
      const conflict = isGoogleEmailInUse(email, { accountId: acc.id });
      if (conflict) {
        res.status(409).json({ error: conflict });
        return;
      }
      acc.linked_google_email = email;
      acc.updated_at = nowIso();
      const updatedUser = buildLocalAuthUser(acc);
      const log = appendAudit(
        'TAUTKAN_GOOGLE',
        'local_accounts',
        acc.id,
        `Menautkan akun Google ke akun "${acc.username}" (${DEFAULT_ROLE_DISPLAY[acc.role]}).`,
        updatedUser
      );
      saveStore(store);
      res.json({ user: updatedUser, log });
    } catch (err) {
      console.error('Link Google failed:', err);
      res.status(401).json({ error: 'Gagal memverifikasi akun Google. Silakan coba lagi.' });
    }
  });

  // Self-service password change for local & delegate accounts ONLY
  app.post('/api/profile/change-password', requireAuth, (req: AuthedRequest, res) => {
    const authUser = req.authUser!;
    if (authUser.authProvider !== 'local') {
      res.status(400).json({ error: 'Pengubahan kata sandi hanya berlaku untuk akun lokal.' });
      return;
    }

    const parsed = changeOwnPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }

    const targetRecord = authUser.is_delegate
      ? findActiveKabanDelegation()
      : store.local_accounts.find((a) => a.id === authUser.id);
    if (!targetRecord || targetRecord.id !== authUser.id) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }

    if (!verifyPassword(parsed.data.current_password, targetRecord.password_salt, targetRecord.password_hash)) {
      res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
      return;
    }

    if (
      targetRecord.must_change_password &&
      parsed.data.new_password === parsed.data.current_password
    ) {
      res.status(400).json({
        error: 'Kata sandi baru harus berbeda dari kata sandi sementara hasil reset.',
      });
      return;
    }

    const { salt, hash } = hashPassword(parsed.data.new_password);
    targetRecord.password_salt = salt;
    targetRecord.password_hash = hash;
    targetRecord.must_change_password = false;
    targetRecord.updated_at = nowIso();

    // Keep current session active, revoke all other sessions for this account
    const currentDigest = req.authToken ? hashToken(req.authToken) : '';
    store.local_sessions = store.local_sessions.filter(
      (s) => s.account_id !== targetRecord.id || (currentDigest && s.token_hash === currentDigest)
    );

    const updatedUser = authUser.is_delegate
      ? buildDelegateAuthUser(targetRecord as KabanDelegationRecord)
      : buildLocalAuthUser(targetRecord as LocalAccountRecord);

    const log = appendAudit(
      'GANTI_SANDI_MANDIRI',
      authUser.is_delegate ? 'kaban_delegation' : 'local_accounts',
      targetRecord.id,
      `Pengguna "${targetRecord.username}" memperbarui kata sandi akun secara mandiri.`,
      updatedUser
    );
    saveStore(store);
    res.json({ ok: true, user: updatedUser, log });
  });

  // Statistics summary
  app.get('/api/statistik', requireAuth, (_req, res) => {
    const perStatus: Record<StatusPengajuan, { count: number; nilai: number }> = {
      MENUNGGU_KABAN: { count: 0, nilai: 0 },
      MENUNGGU_PPTK: { count: 0, nilai: 0 },
      DISETUJUI: { count: 0, nilai: 0 },
      DITOLAK: { count: 0, nilai: 0 },
    };
    const perJenis: Record<JenisPencairan, { count: number; nilai: number }> = {
      ADD: { count: 0, nilai: 0 },
      DD: { count: 0, nilai: 0 },
      SILTAP: { count: 0, nilai: 0 },
      BLT: { count: 0, nilai: 0 },
      BHP: { count: 0, nilai: 0 },
    };
    const perTahap: Record<'1' | '2' | '3' | '4', { count: number; nilai: number }> = {
      '1': { count: 0, nilai: 0 },
      '2': { count: 0, nilai: 0 },
      '3': { count: 0, nilai: 0 },
      '4': { count: 0, nilai: 0 },
    };

    let totalNilai = 0;
    const desaSet = new Set<string>();

    for (const row of store.desa_pencairan_2027) {
      totalNilai += row.nilai_pencairan;
      desaSet.add(row.nama_desa.toUpperCase());
      perStatus[row.status].count += 1;
      perStatus[row.status].nilai += row.nilai_pencairan;
      perJenis[row.jenis_pencairan].count += 1;
      perJenis[row.jenis_pencairan].nilai += row.nilai_pencairan;
      const tKey = String(row.tahap_pencairan) as '1' | '2' | '3' | '4';
      if (perTahap[tKey]) {
        perTahap[tKey].count += 1;
        perTahap[tKey].nilai += row.nilai_pencairan;
      }
    }

    const summary: StatistikSummary = {
      tahun: 2027,
      total_pengajuan: store.desa_pencairan_2027.length,
      total_nilai: totalNilai,
      total_desa_master: store.master_desa_2027.length,
      total_desa_mengajukan: desaSet.size,
      per_status: perStatus,
      per_jenis: perJenis,
      per_tahap: perTahap,
    };

    res.json(summary);
  });

  // List Pengajuan with filters
  app.get('/api/pengajuan', requireAuth, (req, res) => {
    const namaDesaFilter = String(req.query.nama_desa || '').trim().toUpperCase();
    const statusFilter = String(req.query.status || '').trim().toUpperCase();
    const jenisFilter = String(req.query.jenis || '').trim().toUpperCase();
    const tahapFilter = String(req.query.tahap || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const filtered = store.desa_pencairan_2027
      .filter((item) => {
        if (namaDesaFilter && item.nama_desa.toUpperCase() !== namaDesaFilter) return false;
        if (statusFilter && item.status !== statusFilter) return false;
        if (jenisFilter && item.jenis_pencairan !== jenisFilter) return false;
        if (tahapFilter && String(item.tahap_pencairan) !== tahapFilter) return false;
        if (q) {
          const hay = [
            item.nama_desa,
            item.kecamatan,
            item.jenis_pencairan,
            item.catatan,
            item.created_by_name,
            item.status,
            item.kaban_note,
            item.pptk_note,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    res.json({ items: filtered });
  });

  // Detail Pengajuan
  app.get('/api/pengajuan/:id', requireAuth, (req, res) => {
    const item = store.desa_pencairan_2027.find((d) => d.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Data pengajuan tidak ditemukan.' });
      return;
    }
    res.json({ item });
  });

  // Extract structured disbursement fields from uploaded PDF using Gemini Interactions API
  app.post(
    '/api/pengajuan/extract-pdf',
    requireAuth,
    requireRoles(['pmd', 'admin']),
    async (req: AuthedRequest, res) => {
      const parsed = extractPdfSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Berkas PDF tidak valid atau melebihi batas ukuran.' });
        return;
      }

      const rawBase64 = parsed.data.pdf_base64.replace(/^data:application\/pdf;base64,/i, '').trim();
      const headBytes = Buffer.from(rawBase64.slice(0, 16), 'base64').toString('ascii');
      if (!headBytes.startsWith('%PDF-')) {
        res.status(400).json({ error: 'Berkas yang dikirim bukan dokumen PDF yang valid.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Layanan pembacaan otomatis PDF belum dikonfigurasi. Silakan periksa pengaturan GEMINI_API_KEY atau isi formulir secara manual.',
        });
        return;
      }

      try {
        const villageListHint =
          store.master_desa_2027.length > 0
            ? `Referensi daftar desa Kabupaten Mamuju yang terdaftar: ${store.master_desa_2027
                .slice(0, 150)
                .map((m) => (m.kecamatan ? `${m.nama_desa} (KEC. ${m.kecamatan})` : m.nama_desa))
                .join(', ')}.`
            : '';

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction:
            'Anda adalah analis dokumen keuangan desa pada BPKAD Kabupaten Mamuju. Baca dokumen PDF pengajuan pencairan dana desa berbahasa Indonesia dan ekstrak field yang diminta secara akurat. Jika suatu field tidak ditemukan secara jelas pada dokumen, kembalikan string kosong "" atau null (jangan mengarang angka atau nama desa).',
          input: [
            {
              type: 'document',
              mime_type: 'application/pdf',
              data: rawBase64,
            },
            {
              type: 'text',
              text: [
                `Nama berkas: ${parsed.data.file_name}.`,
                'Ekstrak data pengajuan pencairan dana desa dari dokumen PDF terlampir:',
                '- nama_desa: nama desa tanpa kata awalan "Desa"/"Kel." (huruf kapital jika terbaca).',
                '- kecamatan: nama kecamatan tanpa kata awalan "Kec."/"Kecamatan".',
                '- jenis_pencairan: pilih salah satu dari ADD, DD, SILTAP, BLT, BHP (atau "" jika tidak jelas).',
                '  Keterangan: ADD = Alokasi Dana Desa, DD = Dana Desa, SILTAP = Penghasilan Tetap / Tunjangan Perangkat Desa, BLT = Bantuan Langsung Tunai, BHP = Bagi Hasil Pajak & Retribusi.',
                '- tahap_pencairan: angka 1, 2, 3, atau 4 (misal Tahap I=1, Tahap II=2, Tahap III=3, Tahap IV=4, Triwulan 4=4, atau null jika tidak tercantum).',
                '- nilai_pencairan: nominal total pencairan dalam rupiah berupa bilangan bulat tanpa titik/koma (atau null jika tidak tercantum).',
                '- catatan: ringkasan singkat nomor surat pengantar, tanggal surat, atau perihal pengajuan (maks 300 karakter).',
                villageListHint,
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                nama_desa: { type: 'string' },
                kecamatan: { type: 'string' },
                jenis_pencairan: {
                  type: 'string',
                  enum: ['ADD', 'DD', 'SILTAP', 'BLT', 'BHP', ''],
                },
                tahap_pencairan: {
                  type: ['integer', 'null'],
                },
                nilai_pencairan: {
                  type: ['number', 'null'],
                },
                catatan: { type: 'string' },
              },
              required: ['nama_desa', 'kecamatan', 'jenis_pencairan', 'tahap_pencairan', 'nilai_pencairan', 'catatan'],
            },
          },
          store: false,
        });

        const rawJson = interaction.output_text?.trim();
        if (!rawJson) {
          res.status(422).json({
            error: 'Tidak ada data yang berhasil dibaca dari dokumen PDF tersebut. Silakan isi formulir secara manual.',
          });
          return;
        }

        const extracted = JSON.parse(rawJson) as {
          nama_desa?: string;
          kecamatan?: string;
          jenis_pencairan?: string;
          tahap_pencairan?: number | null;
          nilai_pencairan?: number | null;
          catatan?: string;
        };

        const cleanedDesa = extracted.nama_desa ? cleanVillageName(extracted.nama_desa) : '';
        const masterMatch = cleanedDesa
          ? store.master_desa_2027.find((m) => m.nama_desa.toUpperCase() === cleanedDesa)
          : undefined;
        const cleanedKec = extracted.kecamatan
          ? cleanKecamatanName(extracted.kecamatan)
          : masterMatch?.kecamatan || '';

        const validJenis = ['ADD', 'DD', 'SILTAP', 'BLT', 'BHP'].includes(
          String(extracted.jenis_pencairan || '').toUpperCase()
        )
          ? (String(extracted.jenis_pencairan).toUpperCase() as JenisPencairan)
          : null;

        const numTahap = Number(extracted.tahap_pencairan);
        const validTahap: TahapPencairan | null =
          numTahap === 1 || numTahap === 2 || numTahap === 3 || numTahap === 4
            ? numTahap
            : null;

        const numNilai = Number(extracted.nilai_pencairan);
        const validNilai = Number.isFinite(numNilai) && numNilai > 0 ? Math.round(numNilai) : null;

        res.json({
          extracted: {
            nama_desa: cleanedDesa,
            kecamatan: cleanedKec,
            jenis_pencairan: validJenis,
            tahap_pencairan: validTahap,
            nilai_pencairan: validNilai,
            catatan: String(extracted.catatan || '').trim().slice(0, 600),
          },
        });
      } catch (err) {
        console.error('PDF extraction failed:', err);
        const errMsg = err instanceof Error ? err.message : '';
        if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(errMsg)) {
          res.status(502).json({
            error: 'Akses layanan pembacaan otomatis PDF ditolak. Periksa GEMINI_API_KEY di panel Settings > Secrets.',
          });
          return;
        }
        if (/RESOURCE_EXHAUSTED|429/i.test(errMsg)) {
          res.status(429).json({
            error: 'Kuota layanan pembacaan otomatis PDF sedang penuh. Silakan coba lagi atau isi formulir secara manual.',
          });
          return;
        }
        res.status(502).json({
          error: 'Gagal membaca isi dokumen PDF secara otomatis. Anda tetap dapat mengisi formulir secara manual.',
        });
      }
    }
  );

  // Create Pengajuan (PMD or Admin)
  app.post(
    '/api/pengajuan',
    requireAuth,
    requireRoles(['pmd', 'admin']),
    (req: AuthedRequest, res) => {
      const parsed = createPengajuanSchema.safeParse(req.body);
      if (!parsed.success) {
        const msg = parsed.error.issues[0]?.message || 'Data pengajuan tidak valid.';
        res.status(400).json({ error: msg });
        return;
      }

      const normalizedDesa = cleanVillageName(parsed.data.nama_desa);
      const masterMatch = store.master_desa_2027.find(
        (m) => m.nama_desa.toUpperCase() === normalizedDesa
      );
      const kecamatan = parsed.data.kecamatan
        ? cleanKecamatanName(parsed.data.kecamatan)
        : masterMatch?.kecamatan || '';

      const now = nowIso();
      const record: DesaPencairan = {
        id: generateId('pcr'),
        tahun: 2027,
        nama_desa: normalizedDesa,
        kecamatan,
        jenis_pencairan: parsed.data.jenis_pencairan,
        tahap_pencairan: parsed.data.tahap_pencairan as TahapPencairan,
        nilai_pencairan: Math.round(parsed.data.nilai_pencairan),
        catatan: parsed.data.catatan,
        dokumen_pdf: parsed.data.dokumen_pdf,
        status: 'MENUNGGU_KABAN',
        kaban_note: '',
        kaban_approved_at: '',
        kaban_approved_by: '',
        pptk_note: '',
        pptk_verified_at: '',
        pptk_verified_by: '',
        created_by: req.authUser!.username,
        created_by_name: req.authUser!.displayName,
        created_at: now,
        updated_at: now,
      };

      store.desa_pencairan_2027.unshift(record);
      const log = appendAudit(
        'PENGAJUAN_BARU',
        'desa_pencairan_2027',
        record.id,
        `Pengajuan pencairan ${record.jenis_pencairan} Tahap ${record.tahap_pencairan} untuk Desa ${record.nama_desa} sebesar Rp ${record.nilai_pencairan.toLocaleString('id-ID')}.`,
        req.authUser!
      );

      // Automatically register new village into Master Desa if not present yet.
      // If it already exists, keep Master Desa untouched so Admin can review & update mismatches explicitly.
      let autoMasterDesa: MasterDesa | null = null;
      let autoMasterLog: RiwayatAudit | null = null;
      if (!masterMatch && normalizedDesa) {
        autoMasterDesa = {
          id: slugDesaId(normalizedDesa),
          nama_desa: normalizedDesa,
          kecamatan,
          created_at: now,
          updated_at: now,
        };
        store.master_desa_2027.push(autoMasterDesa);
        autoMasterLog = appendAudit(
          'AUTO_MASTER_DESA',
          'master_desa_2027',
          autoMasterDesa.id,
          `Desa ${normalizedDesa}${kecamatan ? ` (Kec. ${kecamatan})` : ''} ditambahkan otomatis ke Master Desa dari pengajuan PMD.`,
          req.authUser!
        );
      }

      createAndBroadcastNotification({
        recipient_role: 'kaban',
        exclude_user_id: req.authUser!.id,
        title: 'Pengajuan Baru Menunggu Persetujuan',
        message: `${record.jenis_pencairan} Tahap ${record.tahap_pencairan} · Desa ${record.nama_desa} (Rp ${record.nilai_pencairan.toLocaleString('id-ID')})`,
        category: 'pengajuan',
        target_tab: 'pengajuan',
      });
      createAndBroadcastNotification({
        recipient_role: 'admin',
        exclude_user_id: req.authUser!.id,
        title: 'Pengajuan Baru Masuk',
        message: `${record.jenis_pencairan} Tahap ${record.tahap_pencairan} · Desa ${record.nama_desa} (Rp ${record.nilai_pencairan.toLocaleString('id-ID')})`,
        category: 'pengajuan',
        target_tab: 'pengajuan',
      });

      saveStore(store);

      res.status(201).json({
        item: record,
        log,
        auto_master_desa: autoMasterDesa,
        auto_master_log: autoMasterLog,
      });
    }
  );

  // Delete Pengajuan (PMD only if MENUNGGU_KABAN; Admin anytime)
  app.delete(
    '/api/pengajuan/:id',
    requireAuth,
    requireRoles(['pmd', 'admin']),
    (req: AuthedRequest, res) => {
      const idx = store.desa_pencairan_2027.findIndex((d) => d.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Data pengajuan tidak ditemukan.' });
        return;
      }
      const target = store.desa_pencairan_2027[idx];
      if (req.authUser!.role === 'pmd' && target.status !== 'MENUNGGU_KABAN') {
        res.status(403).json({
          error: 'Operator PMD hanya dapat menghapus pengajuan yang masih berstatus MENUNGGU_KABAN.',
        });
        return;
      }

      store.desa_pencairan_2027.splice(idx, 1);
      const log = appendAudit(
        'HAPUS_PENGAJUAN',
        'desa_pencairan_2027',
        target.id,
        `Menghapus pengajuan ${target.jenis_pencairan} Tahap ${target.tahap_pencairan} Desa ${target.nama_desa} (status terakhir: ${target.status}, Rp ${target.nilai_pencairan.toLocaleString('id-ID')}).`,
        req.authUser!
      );
      saveStore(store);
      res.json({ ok: true, deletedId: target.id, log });
    }
  );

  // Kaban Decision (MENUNGGU_KABAN -> MENUNGGU_PPTK or DITOLAK)
  app.post(
    '/api/pengajuan/:id/kaban-decision',
    requireAuth,
    requireRoles(['kaban', 'admin']),
    (req: AuthedRequest, res) => {
      const parsed = decisionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data keputusan Kepala Badan tidak valid.' });
        return;
      }
      const item = store.desa_pencairan_2027.find((d) => d.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Data pengajuan tidak ditemukan.' });
        return;
      }
      if (item.status !== 'MENUNGGU_KABAN') {
        res.status(409).json({
          error: `Pengajuan ini tidak dalam status MENUNGGU_KABAN (status saat ini: ${item.status}).`,
        });
        return;
      }
      if (parsed.data.action === 'REJECT' && !parsed.data.note.trim()) {
        res.status(400).json({ error: 'Catatan penolakan wajib diisi oleh Kepala Badan.' });
        return;
      }

      const now = nowIso();
      item.kaban_note = parsed.data.note.trim();
      item.kaban_approved_at = now;
      item.kaban_approved_by = safeActorDisplay(req.authUser!);
      item.status = parsed.data.action === 'APPROVE' ? 'MENUNGGU_PPTK' : 'DITOLAK';
      item.updated_at = now;

      const aksiLabel =
        parsed.data.action === 'APPROVE' ? 'SETUJU_KABAN' : 'TOLAK_KABAN';
      const desc =
        parsed.data.action === 'APPROVE'
          ? `Kepala Badan menyetujui pengajuan ${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa} (diteruskan ke PPTK).${item.kaban_note ? ` Catatan: ${item.kaban_note}` : ''}`
          : `Kepala Badan menolak pengajuan ${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa}. Alasan: ${item.kaban_note}`;

      const log = appendAudit(aksiLabel, 'desa_pencairan_2027', item.id, desc, req.authUser!);
      if (parsed.data.action === 'APPROVE') {
        createAndBroadcastNotification({
          recipient_role: 'pptk',
          exclude_user_id: req.authUser!.id,
          title: 'Siap Diverifikasi PPTK',
          message: `Kepala Badan menyetujui ${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa}.`,
          category: 'keputusan',
          target_tab: 'pengajuan',
        });
        createAndBroadcastNotification({
          recipient_role: 'pmd',
          exclude_user_id: req.authUser!.id,
          title: 'Pengajuan Disetujui Kepala Badan',
          message: `${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa} diteruskan ke PPTK.`,
          category: 'keputusan',
          target_tab: 'pengajuan',
        });
      } else {
        createAndBroadcastNotification({
          recipient_role: 'pmd',
          exclude_user_id: req.authUser!.id,
          title: 'Pengajuan Ditolak Kepala Badan',
          message: `${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa}: ${item.kaban_note}`,
          category: 'keputusan',
          target_tab: 'pengajuan',
        });
      }
      saveStore(store);
      res.json({ item, log });
    }
  );

  // PPTK Decision (MENUNGGU_PPTK -> DISETUJUI or DITOLAK)
  app.post(
    '/api/pengajuan/:id/pptk-decision',
    requireAuth,
    requireRoles(['pptk', 'admin']),
    (req: AuthedRequest, res) => {
      const parsed = decisionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data verifikasi PPTK tidak valid.' });
        return;
      }
      const item = store.desa_pencairan_2027.find((d) => d.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Data pengajuan tidak ditemukan.' });
        return;
      }
      if (item.status !== 'MENUNGGU_PPTK') {
        res.status(409).json({
          error: `Pengajuan ini tidak dalam status MENUNGGU_PPTK (status saat ini: ${item.status}).`,
        });
        return;
      }
      if (parsed.data.action === 'REJECT' && !parsed.data.note.trim()) {
        res.status(400).json({ error: 'Catatan penolakan wajib diisi oleh PPTK.' });
        return;
      }

      const now = nowIso();
      item.pptk_note = parsed.data.note.trim();
      item.pptk_verified_at = now;
      item.pptk_verified_by = req.authUser!.displayName || req.authUser!.username;
      item.status = parsed.data.action === 'APPROVE' ? 'DISETUJUI' : 'DITOLAK';
      item.updated_at = now;

      const aksiLabel =
        parsed.data.action === 'APPROVE' ? 'VERIFIKASI_PPTK' : 'TOLAK_PPTK';
      const desc =
        parsed.data.action === 'APPROVE'
          ? `PPTK memverifikasi (Siap SPP SIPD) pengajuan ${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa}.${item.pptk_note ? ` Catatan: ${item.pptk_note}` : ''}`
          : `PPTK menolak pengajuan ${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa}. Alasan: ${item.pptk_note}`;

      const log = appendAudit(aksiLabel, 'desa_pencairan_2027', item.id, desc, req.authUser!);
      if (parsed.data.action === 'APPROVE') {
        createAndBroadcastNotification({
          recipient_role: 'pmd',
          exclude_user_id: req.authUser!.id,
          title: 'Verifikasi PPTK Selesai — Siap SPP SIPD',
          message: `${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa} telah disetujui penuh.`,
          category: 'keputusan',
          target_tab: 'pengajuan',
        });
        createAndBroadcastNotification({
          recipient_role: 'kaban',
          exclude_user_id: req.authUser!.id,
          title: 'Pengajuan Selesai Diverifikasi PPTK',
          message: `${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa} siap SPP SIPD.`,
          category: 'keputusan',
          target_tab: 'pengajuan',
        });
      } else {
        createAndBroadcastNotification({
          recipient_role: 'pmd',
          exclude_user_id: req.authUser!.id,
          title: 'Pengajuan Ditolak PPTK',
          message: `${item.jenis_pencairan} Tahap ${item.tahap_pencairan} Desa ${item.nama_desa}: ${item.pptk_note}`,
          category: 'keputusan',
          target_tab: 'pengajuan',
        });
      }
      saveStore(store);
      res.json({ item, log });
    }
  );

  // Rekapitulasi per Desa
  app.get('/api/rekapitulasi', requireAuth, (_req, res) => {
    const map = new Map<string, RekapDesaItem>();

    // Seed with master desa so villages without submissions can be tracked too
    for (const m of store.master_desa_2027) {
      const key = m.nama_desa.toUpperCase();
      map.set(key, {
        nama_desa: key,
        kecamatan: m.kecamatan || '',
        total_pengajuan: 0,
        total_nilai: 0,
        menunggu_kaban: 0,
        menunggu_pptk: 0,
        disetujui: 0,
        disetujui_nilai: 0,
        ditolak: 0,
        per_jenis: { ADD: 0, DD: 0, SILTAP: 0, BLT: 0, BHP: 0 },
      });
    }

    for (const row of store.desa_pencairan_2027) {
      const key = row.nama_desa.toUpperCase();
      let entry = map.get(key);
      if (!entry) {
        entry = {
          nama_desa: key,
          kecamatan: row.kecamatan || '',
          total_pengajuan: 0,
          total_nilai: 0,
          menunggu_kaban: 0,
          menunggu_pptk: 0,
          disetujui: 0,
          disetujui_nilai: 0,
          ditolak: 0,
          per_jenis: { ADD: 0, DD: 0, SILTAP: 0, BLT: 0, BHP: 0 },
        };
        map.set(key, entry);
      }
      if (!entry.kecamatan && row.kecamatan) entry.kecamatan = row.kecamatan;
      entry.total_pengajuan += 1;
      entry.total_nilai += row.nilai_pencairan;
      entry.per_jenis[row.jenis_pencairan] += row.nilai_pencairan;
      if (row.status === 'MENUNGGU_KABAN') entry.menunggu_kaban += 1;
      if (row.status === 'MENUNGGU_PPTK') entry.menunggu_pptk += 1;
      if (row.status === 'DISETUJUI') {
        entry.disetujui += 1;
        entry.disetujui_nilai += row.nilai_pencairan;
      }
      if (row.status === 'DITOLAK') entry.ditolak += 1;
    }

    const items = Array.from(map.values()).sort((a, b) => {
      if (b.total_nilai !== a.total_nilai) return b.total_nilai - a.total_nilai;
      return a.nama_desa.localeCompare(b.nama_desa);
    });

    res.json({ items });
  });

  // Master Desa
  app.get('/api/master-desa', requireAuth, (_req, res) => {
    const items = [...store.master_desa_2027].sort((a, b) =>
      a.nama_desa.localeCompare(b.nama_desa)
    );
    res.json({ items });
  });

  // Match all PMD submissions against Master Desa (Admin only)
  app.get(
    '/api/master-desa/sync-preview',
    requireAuth,
    requireRoles(['admin']),
    (_req, res) => {
      const masterByName = new Map<string, MasterDesa>();
      for (const m of store.master_desa_2027) {
        masterByName.set(m.nama_desa.toUpperCase(), m);
      }

      const missingMap = new Map<string, MasterDesaMissingItem>();
      const mismatchMap = new Map<string, MasterDesaMismatchItem>();

      // Process oldest->newest or sort by created_at so latest kecamatan wins
      const sortedSubmissions = [...store.desa_pencairan_2027].sort((a, b) =>
        a.created_at.localeCompare(b.created_at)
      );

      for (const p of sortedSubmissions) {
        const desaUpper = cleanVillageName(p.nama_desa);
        if (!desaUpper) continue;
        const kecUpper = cleanKecamatanName(p.kecamatan || '');
        const existing = masterByName.get(desaUpper);

        if (!existing) {
          const prev = missingMap.get(desaUpper);
          if (prev) {
            prev.pengajuan_count += 1;
            if (kecUpper) prev.kecamatan = kecUpper;
            if (p.created_at > prev.latest_at) prev.latest_at = p.created_at;
          } else {
            missingMap.set(desaUpper, {
              nama_desa: desaUpper,
              kecamatan: kecUpper,
              pengajuan_count: 1,
              latest_at: p.created_at,
            });
          }
        } else if (kecUpper && existing.kecamatan.toUpperCase() !== kecUpper) {
          const prev = mismatchMap.get(desaUpper);
          if (prev) {
            prev.pengajuan_count += 1;
            prev.pengajuan_kecamatan = kecUpper;
            if (p.created_at > prev.latest_at) prev.latest_at = p.created_at;
          } else {
            mismatchMap.set(desaUpper, {
              master_id: existing.id,
              nama_desa: existing.nama_desa,
              master_kecamatan: existing.kecamatan || '',
              pengajuan_kecamatan: kecUpper,
              pengajuan_count: 1,
              latest_at: p.created_at,
            });
          }
        }
      }

      const preview: MasterDesaSyncPreview = {
        missing_in_master: Array.from(missingMap.values()).sort((a, b) =>
          a.nama_desa.localeCompare(b.nama_desa)
        ),
        mismatched: Array.from(mismatchMap.values()).sort((a, b) =>
          a.nama_desa.localeCompare(b.nama_desa)
        ),
      };
      res.json(preview);
    }
  );

  // Update a single Master Desa record (nama_desa and/or kecamatan, Admin only)
  app.put(
    '/api/master-desa/:id',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const schema = z.object({
        nama_desa: z.string().trim().min(1).max(150).optional(),
        kecamatan: z.string().trim().max(150),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data desa tidak valid.' });
        return;
      }

      const existing = store.master_desa_2027.find((m) => m.id === req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Data desa tidak ditemukan.' });
        return;
      }

      const prevDesa = existing.nama_desa;
      const prevKec = existing.kecamatan || '(kosong)';

      let newDesa = prevDesa;
      if (parsed.data.nama_desa !== undefined) {
        newDesa = cleanVillageName(parsed.data.nama_desa);
        if (!newDesa) {
          res.status(400).json({ error: 'Nama desa tidak boleh kosong.' });
          return;
        }
        const duplicate = store.master_desa_2027.find(
          (m) => m.id !== existing.id && m.nama_desa.toUpperCase() === newDesa
        );
        if (duplicate) {
          res.status(409).json({
            error: `Nama desa ${newDesa} sudah terdaftar pada Master Desa.`,
          });
          return;
        }
      }

      const newKec = cleanKecamatanName(parsed.data.kecamatan || '');
      existing.nama_desa = newDesa;
      existing.kecamatan = newKec;
      existing.updated_at = nowIso();

      const changes: string[] = [];
      if (prevDesa !== newDesa) {
        changes.push(`nama dari "${prevDesa}" menjadi "${newDesa}"`);
      }
      if (prevKec !== (newKec || '(kosong)')) {
        changes.push(`kecamatan dari "${prevKec}" menjadi "${newKec || '(kosong)'}"`);
      }
      const desc =
        changes.length > 0
          ? `Memperbarui Master Desa ${newDesa}: ${changes.join(', ')}.`
          : `Menyimpan ulang Master Desa ${newDesa}.`;

      const log = appendAudit(
        'PERBARUI_MASTER_DESA',
        'master_desa_2027',
        existing.id,
        desc,
        req.authUser!
      );
      saveStore(store);
      res.json({ item: existing, log });
    }
  );

  app.post(
    '/api/master-desa/bulk',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const parsed = bulkDesaSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Format data desa tidak valid.' });
        return;
      }

      const now = nowIso();
      let inserted = 0;
      let updated = 0;
      let skippedDuplicate = 0;
      const seenBatch = new Set<string>();
      const upsertedItems: MasterDesa[] = [];

      for (const rawItem of parsed.data.items) {
        const namaDesa = cleanVillageName(rawItem.nama_desa);
        if (!namaDesa) continue;
        if (seenBatch.has(namaDesa)) {
          skippedDuplicate += 1;
          continue;
        }
        seenBatch.add(namaDesa);
        const kecamatan = cleanKecamatanName(rawItem.kecamatan || '');
        const existing = store.master_desa_2027.find(
          (m) => m.nama_desa.toUpperCase() === namaDesa
        );
        if (existing) {
          if (kecamatan && existing.kecamatan !== kecamatan) {
            existing.kecamatan = kecamatan;
            existing.updated_at = now;
            updated += 1;
            upsertedItems.push(existing);
          } else {
            skippedDuplicate += 1;
          }
        } else {
          const item: MasterDesa = {
            id: slugDesaId(namaDesa),
            nama_desa: namaDesa,
            kecamatan,
            created_at: now,
            updated_at: now,
          };
          store.master_desa_2027.push(item);
          inserted += 1;
          upsertedItems.push(item);
        }
      }

      const log = appendAudit(
        'IMPORT_MASTER_DESA',
        'master_desa_2027',
        'bulk',
        `Memproses master desa: ${inserted} ditambahkan, ${updated} diperbarui kecamatan, ${skippedDuplicate} duplikat dilewati.`,
        req.authUser!
      );
      saveStore(store);
      res.json({
        inserted,
        updated,
        skippedDuplicate,
        items: upsertedItems,
        total: store.master_desa_2027.length,
        log,
      });
    }
  );

  app.delete(
    '/api/master-desa/:id',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const idx = store.master_desa_2027.findIndex((m) => m.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Data desa tidak ditemukan.' });
        return;
      }
      const target = store.master_desa_2027[idx];
      store.master_desa_2027.splice(idx, 1);
      const log = appendAudit(
        'HAPUS_MASTER_DESA',
        'master_desa_2027',
        target.id,
        `Menghapus desa ${target.nama_desa}${target.kecamatan ? ` (Kec. ${target.kecamatan})` : ''} dari master desa.`,
        req.authUser!
      );
      saveStore(store);
      res.json({ ok: true, deletedId: target.id, log });
    }
  );

  // Settings (read for all authenticated roles so PMD form sees locked Drive email)
  app.get('/api/settings', requireAuth, (_req, res) => {
    res.json({ settings: store.desa_settings_2027 });
  });

  app.put(
    '/api/settings',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const parsed = settingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pengaturan tidak valid.' });
        return;
      }
      const now = nowIso();
      store.desa_settings_2027 = {
        id: 'default',
        drive_account_email: parsed.data.drive_account_email.toLowerCase(),
        drive_folder_name: parsed.data.drive_folder_name,
        drive_folder_id: parsed.data.drive_folder_id,
        share_read_only_with_link: parsed.data.share_read_only_with_link,
        updated_by: req.authUser!.displayName || req.authUser!.username,
        updated_at: now,
      };
      const log = appendAudit(
        'UPDATE_PENGATURAN_DRIVE',
        'desa_settings_2027',
        'default',
        `Memperbarui pengaturan Google Drive resmi (Email: ${store.desa_settings_2027.drive_account_email || 'Belum dikunci'}, Folder: ${store.desa_settings_2027.drive_folder_name}, Berbagi hanya-baca: ${store.desa_settings_2027.share_read_only_with_link ? 'Ya' : 'Tidak'}).`,
        req.authUser!
      );
      saveStore(store);
      res.json({ settings: store.desa_settings_2027, log });
    }
  );

  // Riwayat Audit (admin sees all logs; non-admin only sees disbursement activity logs without exposing emails)
  app.get('/api/riwayat', requireAuth, (req: AuthedRequest, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 200, 1), 1000);
    const isAdmin = req.authUser?.role === 'admin';
    const items = store.riwayat
      .filter((r) => {
        if (r.peran === 'admin') return false;
        if (!isAdmin && r.entitas !== 'desa_pencairan_2027') return false;
        if (!q) return true;
        return [r.aksi, r.deskripsi, r.pelaku, r.peran, r.entitas]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .slice(0, limitNum)
      .map((r) => {
        if (isAdmin) return r;
        const safePelaku =
          EMAIL_REGEX.test(r.pelaku.trim())
            ? r.peran === 'admin'
              ? 'Admin Utama BPKAD'
              : 'Petugas'
            : r.pelaku;
        return {
          ...r,
          pelaku: safePelaku,
          pelaku_username: undefined,
        };
      });
    res.json({ items });
  });

  // Self-service e-Kinerja Activity Recap (strictly scoped to the authenticated user)
  app.get('/api/ekinerja', requireAuth, (req: AuthedRequest, res) => {
    const authUser = req.authUser!;
    const currentYear = new Date().getFullYear();
    const bulanRaw = Number(req.query.bulan);
    const tahunRaw = Number(req.query.tahun);
    const bulan = Number.isInteger(bulanRaw) && bulanRaw >= 0 && bulanRaw <= 12 ? bulanRaw : 0;
    const tahun =
      Number.isInteger(tahunRaw) && tahunRaw >= 2020 && tahunRaw <= 2100
        ? tahunRaw
        : currentYear;

    const pengajuanById = new Map<string, DesaPencairan>();
    for (const p of store.desa_pencairan_2027) {
      pengajuanById.set(p.id, p);
    }

    const availableYearsSet = new Set<number>([currentYear, 2027]);
    const collected: EkinerjaActivityItem[] = [];
    const seenKeys = new Set<string>();

    // 1) Activities from audit log matching this user (exclude admin actions)
    for (const log of store.riwayat) {
      if (log.peran === 'admin') continue;
      if (!matchesAuthUser(authUser, log.pelaku_id, log.pelaku_username, log.pelaku)) {
        continue;
      }
      const d = new Date(log.created_at);
      if (Number.isNaN(d.getTime())) continue;
      availableYearsSet.add(d.getFullYear());

      if (d.getFullYear() !== tahun) continue;
      if (bulan !== 0 && d.getMonth() + 1 !== bulan) continue;

      const dedupKey = `${log.aksi}:${log.entitas_id}`;
      seenKeys.add(dedupKey);

      const linked = log.entitas === 'desa_pencairan_2027' ? pengajuanById.get(log.entitas_id) : undefined;
      const mapped = mapAuditLabel(log.aksi);
      collected.push({
        id: log.id,
        created_at: log.created_at,
        kategori: mapped.kategori,
        aksi: log.aksi,
        label_aksi: mapped.label,
        nama_desa: linked?.nama_desa || '',
        detail_singkat: linked ? `${linked.jenis_pencairan} · Tahap ${linked.tahap_pencairan}` : '',
        deskripsi: log.deskripsi,
        nilai_pencairan: linked ? linked.nilai_pencairan : 0,
      });
    }

    // Track action+entity keys that ALREADY have an explicit audit log with pelaku_id
    // so rotated accounts never inherit fallback rows from a previous official.
    const attributedLogKeys = new Set<string>();
    for (const log of store.riwayat) {
      if (log.pelaku_id && log.pelaku_id.trim()) {
        attributedLogKeys.add(`${log.aksi}:${log.entitas_id}`);
      }
    }

    // 2) Fallback: include direct pengajuan / approval records ONLY if no explicit pelaku_id audit log exists
    //    and never attribute records to admin accounts
    if (authUser.role !== 'admin') {
      for (const p of store.desa_pencairan_2027) {
      if (
        !attributedLogKeys.has(`PENGAJUAN_BARU:${p.id}`) &&
        matchesAuthUser(authUser, undefined, p.created_by, p.created_by_name)
      ) {
        const d = new Date(p.created_at);
        if (!Number.isNaN(d.getTime())) {
          availableYearsSet.add(d.getFullYear());
          if (
            d.getFullYear() === tahun &&
            (bulan === 0 || d.getMonth() + 1 === bulan) &&
            !seenKeys.has(`PENGAJUAN_BARU:${p.id}`)
          ) {
            seenKeys.add(`PENGAJUAN_BARU:${p.id}`);
            collected.push({
              id: `pcr_new_${p.id}`,
              created_at: p.created_at,
              kategori: 'PENGAJUAN',
              aksi: 'PENGAJUAN_BARU',
              label_aksi: 'Pengajuan Baru',
              nama_desa: p.nama_desa,
              detail_singkat: `${p.jenis_pencairan} · Tahap ${p.tahap_pencairan}`,
              deskripsi: `Pengajuan pencairan ${p.jenis_pencairan} Tahap ${p.tahap_pencairan} untuk Desa ${p.nama_desa}.`,
              nilai_pencairan: p.nilai_pencairan,
            });
          }
        }
      }

      if (p.kaban_approved_at) {
        const isReject = p.status === 'DITOLAK' && !p.pptk_verified_at;
        const aksi = isReject ? 'TOLAK_KABAN' : 'SETUJU_KABAN';
        if (
          !attributedLogKeys.has(`${aksi}:${p.id}`) &&
          matchesAuthUser(authUser, undefined, undefined, p.kaban_approved_by)
        ) {
          const d = new Date(p.kaban_approved_at);
          if (!Number.isNaN(d.getTime())) {
            availableYearsSet.add(d.getFullYear());
            if (
              d.getFullYear() === tahun &&
              (bulan === 0 || d.getMonth() + 1 === bulan) &&
              !seenKeys.has(`${aksi}:${p.id}`)
            ) {
              seenKeys.add(`${aksi}:${p.id}`);
              const mapped = mapAuditLabel(aksi);
              collected.push({
                id: `pcr_kaban_${p.id}`,
                created_at: p.kaban_approved_at,
                kategori: mapped.kategori,
                aksi,
                label_aksi: mapped.label,
                nama_desa: p.nama_desa,
                detail_singkat: `${p.jenis_pencairan} · Tahap ${p.tahap_pencairan}`,
                deskripsi: isReject
                  ? `Penolakan Kepala Badan untuk Desa ${p.nama_desa}.${p.kaban_note ? ` Alasan: ${p.kaban_note}` : ''}`
                  : `Persetujuan Kepala Badan untuk Desa ${p.nama_desa}.${p.kaban_note ? ` Catatan: ${p.kaban_note}` : ''}`,
                nilai_pencairan: p.nilai_pencairan,
              });
            }
          }
        }
      }

      if (p.pptk_verified_at) {
        const isReject = p.status === 'DITOLAK';
        const aksi = isReject ? 'TOLAK_PPTK' : 'VERIFIKASI_PPTK';
        if (
          !attributedLogKeys.has(`${aksi}:${p.id}`) &&
          matchesAuthUser(authUser, undefined, undefined, p.pptk_verified_by)
        ) {
          const d = new Date(p.pptk_verified_at);
          if (!Number.isNaN(d.getTime())) {
            availableYearsSet.add(d.getFullYear());
            if (
              d.getFullYear() === tahun &&
              (bulan === 0 || d.getMonth() + 1 === bulan) &&
              !seenKeys.has(`${aksi}:${p.id}`)
            ) {
              seenKeys.add(`${aksi}:${p.id}`);
              const mapped = mapAuditLabel(aksi);
              collected.push({
                id: `pcr_pptk_${p.id}`,
                created_at: p.pptk_verified_at,
                kategori: mapped.kategori,
                aksi,
                label_aksi: mapped.label,
                nama_desa: p.nama_desa,
                detail_singkat: `${p.jenis_pencairan} · Tahap ${p.tahap_pencairan}`,
                deskripsi: isReject
                  ? `Penolakan PPTK untuk Desa ${p.nama_desa}.${p.pptk_note ? ` Alasan: ${p.pptk_note}` : ''}`
                  : `Verifikasi PPTK (Siap SPP SIPD) untuk Desa ${p.nama_desa}.${p.pptk_note ? ` Catatan: ${p.pptk_note}` : ''}`,
                nilai_pencairan: p.nilai_pencairan,
              });
            }
          }
        }
      }
    }
    }

    collected.sort((a, b) => b.created_at.localeCompare(a.created_at));

    const summary = collected.reduce(
      (acc, it) => {
        acc.total_aktivitas += 1;
        if (it.kategori === 'PENGAJUAN') acc.pengajuan_dibuat += 1;
        if (it.kategori === 'PERSETUJUAN' || it.kategori === 'VERIFIKASI') acc.disetujui_verifikasi += 1;
        if (it.kategori === 'PENOLAKAN') acc.penolakan += 1;
        if (it.kategori === 'HAPUS') acc.penghapusan += 1;
        acc.total_nominal += it.nilai_pencairan;
        return acc;
      },
      {
        total_aktivitas: 0,
        pengajuan_dibuat: 0,
        disetujui_verifikasi: 0,
        penolakan: 0,
        penghapusan: 0,
        total_nominal: 0,
      }
    );

    const response: EkinerjaResponse = {
      bulan,
      tahun,
      available_years: Array.from(availableYearsSet).sort((a, b) => b - a),
      summary,
      items: collected,
    };

    res.json(response);
  });

  // Local Accounts Management (Admin only)
  app.get(
    '/api/accounts',
    requireAuth,
    requireRoles(['admin']),
    (_req, res) => {
      const items = store.local_accounts
        .map(toLocalAccountPublic)
        .sort((a, b) => a.role.localeCompare(b.role) || a.username.localeCompare(b.username));
      res.json({ items });
    }
  );

  app.post(
    '/api/accounts',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const parsed = createAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data akun tidak valid.' });
        return;
      }
      const lower = parsed.data.username.toLowerCase();
      if (store.local_accounts.some((a) => a.username.toLowerCase() === lower)) {
        res.status(409).json({ error: 'Username sudah digunakan.' });
        return;
      }
      const activeDel = findActiveKabanDelegation();
      if (activeDel && activeDel.username.toLowerCase() === lower) {
        res.status(409).json({ error: 'Username sedang dipakai oleh delegasi Plh. Kepala Badan.' });
        return;
      }
      // Enforce 1 active account per role (no double roles)
      const existingRole = store.local_accounts.find((a) => a.role === parsed.data.role);
      if (existingRole) {
        res.status(409).json({
          error: `Peran ${DEFAULT_ROLE_DISPLAY[parsed.data.role]} sudah memiliki akun aktif ("${existingRole.username}"). Untuk pergantian pejabat, gunakan aksi Reset Akun Google pada akun tersebut.`,
        });
        return;
      }

      const generatedPassword = generateReadablePassword(10);
      const { salt, hash } = hashPassword(generatedPassword);
      const now = nowIso();
      const rec: LocalAccountRecord = {
        id: generateId('acc'),
        username: lower,
        display_name: DEFAULT_ROLE_DISPLAY[parsed.data.role],
        nip: '',
        jabatan: '',
        instansi: '',
        no_hp: '',
        linked_google_email: '',
        profile_completed: false,
        role: parsed.data.role,
        password_salt: salt,
        password_hash: hash,
        created_at: now,
        updated_at: now,
      };
      store.local_accounts.push(rec);
      const log = appendAudit(
        'BUAT_AKUN_LOKAL',
        'local_accounts',
        rec.id,
        `Membuat akun lokal "${rec.username}" dengan peran ${DEFAULT_ROLE_DISPLAY[rec.role]} (kata sandi dibuat otomatis).`,
        req.authUser!
      );
      saveStore(store);
      res.status(201).json({
        item: toLocalAccountPublic(rec),
        generated_password: generatedPassword,
        log,
      });
    }
  );

  // Auto-generate new password (Admin only)
  app.post(
    '/api/accounts/:id/reset-password',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const acc = store.local_accounts.find((a) => a.id === req.params.id);
      if (!acc) {
        res.status(404).json({ error: 'Akun lokal tidak ditemukan.' });
        return;
      }
      const generatedPassword = generateReadablePassword(10);
      const { salt, hash } = hashPassword(generatedPassword);
      acc.password_salt = salt;
      acc.password_hash = hash;
      acc.must_change_password = true;
      acc.updated_at = nowIso();
      store.local_sessions = store.local_sessions.filter((s) => s.account_id !== acc.id);
      const log = appendAudit(
        'RESET_SANDI_AKUN',
        'local_accounts',
        acc.id,
        `Mereset kata sandi otomatis untuk akun "${acc.username}" (${DEFAULT_ROLE_DISPLAY[acc.role]}) dan mengakhiri sesi aktif.`,
        req.authUser!
      );
      createAndBroadcastNotification({
        recipient_id: acc.id,
        title: 'Kata Sandi Anda Telah Direset',
        message: 'Admin telah mereset kata sandi akun Anda. Anda wajib membuat kata sandi baru saat login berikutnya.',
        category: 'akun',
      });
      saveStore(store);
      res.json({ ok: true, generated_password: generatedPassword, log });
    }
  );

  // Reset Google link & optional official handover (preserves old official's history & e-Kinerja!)
  app.post(
    '/api/accounts/:id/reset-google',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const parsed = resetGoogleSchema.safeParse(req.body || {});
      const replaceOfficial = parsed.success ? parsed.data.replace_official : true;

      const acc = store.local_accounts.find((a) => a.id === req.params.id);
      if (!acc) {
        res.status(404).json({ error: 'Akun lokal tidak ditemukan.' });
        return;
      }

      const oldId = acc.id;
      const oldDisplay = acc.display_name || acc.username;
      const hadGoogle = Boolean((acc.linked_google_email || '').trim());
      acc.linked_google_email = '';
      acc.updated_at = nowIso();

      // Terminate all active sessions tied to the previous official
      store.local_sessions = store.local_sessions.filter((s) => s.account_id !== oldId);

      let generatedPassword: string | undefined;
      let logDesc: string;

      if (replaceOfficial) {
        // Rotate account ID so old official's audit trail & e-Kinerja stay permanently isolated
        acc.id = generateId('acc');
        acc.display_name = DEFAULT_ROLE_DISPLAY[acc.role];
        acc.nip = '';
        acc.jabatan = '';
        acc.instansi = '';
        acc.no_hp = '';
        acc.profile_completed = false;
        acc.must_change_password = true;
        generatedPassword = generateReadablePassword(10);
        const { salt, hash } = hashPassword(generatedPassword);
        acc.password_salt = salt;
        acc.password_hash = hash;
        logDesc = `Pergantian pejabat pada akun "${acc.username}" (${DEFAULT_ROLE_DISPLAY[acc.role]}): tautan Google dilepas, profil lama (${oldDisplay}) diarsipkan pada riwayat sebelumnya, identitas direset, dan kata sandi baru dibuat otomatis.`;
      } else {
        logDesc = `Melepas tautan akun Google dari akun "${acc.username}" (${DEFAULT_ROLE_DISPLAY[acc.role]})${hadGoogle ? '' : ' (sebelumnya belum tertaut)'} dan mengakhiri sesi aktif.`;
      }

      const log = appendAudit(
        'RESET_GOOGLE_AKUN',
        'local_accounts',
        acc.id,
        logDesc,
        req.authUser!
      );
      saveStore(store);
      res.json({
        ok: true,
        item: toLocalAccountPublic(acc),
        generated_password: generatedPassword,
        log,
      });
    }
  );

  app.delete(
    '/api/accounts/:id',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const idx = store.local_accounts.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Akun lokal tidak ditemukan.' });
        return;
      }
      const target = store.local_accounts[idx];
      store.local_accounts.splice(idx, 1);
      store.local_sessions = store.local_sessions.filter((s) => s.account_id !== target.id);
      const log = appendAudit(
        'HAPUS_AKUN_LOKAL',
        'local_accounts',
        target.id,
        `Menghapus akun lokal "${target.username}" (${target.role.toUpperCase()}).`,
        req.authUser!
      );
      saveStore(store);
      res.json({ ok: true, deletedId: target.id, log });
    }
  );

  // Kaban Delegation (Kepala Badan non-delegate & Admin Utama ONLY)
  app.get(
    '/api/delegasi-kaban',
    requireAuth,
    requireRoles(['kaban', 'admin']),
    (req: AuthedRequest, res) => {
      if (req.authUser?.is_delegate) {
        res.status(403).json({ error: 'Pejabat delegasi tidak dapat mengelola delegasi lanjutan.' });
        return;
      }
      const active = findActiveKabanDelegation();
      res.json({
        delegation: active ? toKabanDelegationPublic(active) : null,
      });
    }
  );

  app.post(
    '/api/delegasi-kaban',
    requireAuth,
    requireRoles(['kaban', 'admin']),
    (req: AuthedRequest, res) => {
      if (req.authUser?.is_delegate) {
        res.status(403).json({ error: 'Pejabat delegasi tidak diperbolehkan membuat delegasi baru.' });
        return;
      }
      const parsed = createDelegationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data delegasi tidak valid.' });
        return;
      }
      const lower = parsed.data.username.toLowerCase();
      if (store.local_accounts.some((a) => a.username.toLowerCase() === lower)) {
        res.status(409).json({ error: 'Username sudah digunakan oleh akun lokal utama.' });
        return;
      }
      const googleEmail = (parsed.data.google_email || '').trim().toLowerCase();
      if (googleEmail) {
        const conflict = isGoogleEmailInUse(googleEmail, {
          delegationId: store.kaban_delegation?.id,
        });
        if (conflict) {
          res.status(409).json({ error: conflict });
          return;
        }
      }

      // Terminate any previous delegate sessions before replacing
      if (store.kaban_delegation) {
        const prevId = store.kaban_delegation.id;
        store.local_sessions = store.local_sessions.filter(
          (s) => !(s.is_delegate || s.account_id === prevId)
        );
      }

      const generatedPassword = generateReadablePassword(10);
      const { salt, hash } = hashPassword(generatedPassword);
      const now = nowIso();
      const delegatorName = safeActorDisplay(req.authUser!);

      const rec: KabanDelegationRecord = {
        id: generateId('del'),
        username: lower,
        display_name: 'Plh. Kepala Badan',
        nip: '',
        jabatan: 'Plh. Kepala Badan',
        instansi: 'BPKAD Kabupaten Mamuju',
        no_hp: '',
        google_email: googleEmail,
        profile_completed: false,
        note: parsed.data.note || '',
        expires_at: parsed.data.expires_at || '',
        delegated_by_name: delegatorName,
        password_salt: salt,
        password_hash: hash,
        active: true,
        created_at: now,
        updated_at: now,
      };
      store.kaban_delegation = rec;

      const log = appendAudit(
        'BUAT_DELEGASI_KABAN',
        'kaban_delegation',
        rec.id,
        `Membuat delegasi wewenang Kepala Badan untuk username "${rec.username}"${rec.expires_at ? ` (berlaku s.d. ${rec.expires_at})` : ''}${rec.note ? `. Catatan: ${rec.note}` : ''}.`,
        req.authUser!
      );
      createAndBroadcastNotification({
        recipient_role: 'all',
        exclude_user_id: req.authUser!.id,
        title: 'Delegasi Plh. Kepala Badan Aktif',
        message: `Wewenang Kepala Badan didelegasikan sementara kepada akun "${rec.username}"${rec.expires_at ? ` s.d. ${rec.expires_at}` : ''}.`,
        category: 'sistem',
      });
      saveStore(store);
      res.status(201).json({
        delegation: toKabanDelegationPublic(rec),
        generated_password: generatedPassword,
        log,
      });
    }
  );

  app.delete(
    '/api/delegasi-kaban',
    requireAuth,
    requireRoles(['kaban', 'admin']),
    (req: AuthedRequest, res) => {
      if (req.authUser?.is_delegate) {
        res.status(403).json({ error: 'Pejabat delegasi tidak dapat mencabut delegasi.' });
        return;
      }
      const existing = store.kaban_delegation;
      if (!existing || !existing.active) {
        res.status(404).json({ error: 'Tidak ada delegasi Kepala Badan yang aktif.' });
        return;
      }
      existing.active = false;
      existing.updated_at = nowIso();
      store.local_sessions = store.local_sessions.filter(
        (s) => !(s.is_delegate || s.account_id === existing.id)
      );
      const log = appendAudit(
        'CABUT_DELEGASI_KABAN',
        'kaban_delegation',
        existing.id,
        `Mencabut delegasi wewenang Kepala Badan dari username "${existing.username}" (${existing.display_name}).`,
        req.authUser!
      );
      saveStore(store);
      res.json({ ok: true, log });
    }
  );

  // Sync restore endpoint (Admin only, used when restoring from Firestore backup on cold start)
  app.post(
    '/api/sync/restore',
    requireAuth,
    requireRoles(['admin']),
    (req: AuthedRequest, res) => {
      const parsed = restoreSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Format payload sinkronisasi tidak valid.' });
        return;
      }
      const force = Boolean(parsed.data.force);
      let restored = false;

      if (
        Array.isArray(parsed.data.desa_pencairan_2027) &&
        parsed.data.desa_pencairan_2027.length > 0 &&
        (force || store.desa_pencairan_2027.length === 0)
      ) {
        store.desa_pencairan_2027 = parsed.data.desa_pencairan_2027 as DesaPencairan[];
        restored = true;
      }
      if (
        Array.isArray(parsed.data.master_desa_2027) &&
        parsed.data.master_desa_2027.length > 0 &&
        (force || store.master_desa_2027.length === 0)
      ) {
        store.master_desa_2027 = parsed.data.master_desa_2027 as MasterDesa[];
        restored = true;
      }
      if (
        parsed.data.desa_settings_2027?.id === 'default' &&
        (force || !store.desa_settings_2027.drive_account_email)
      ) {
        store.desa_settings_2027 = {
          ...defaultSettings(),
          ...parsed.data.desa_settings_2027,
        };
        restored = true;
      }
      if (
        Array.isArray(parsed.data.riwayat) &&
        parsed.data.riwayat.length > 0 &&
        (force || store.riwayat.length === 0)
      ) {
        store.riwayat = (parsed.data.riwayat as RiwayatAudit[]).filter(
          (r) => r && r.peran !== 'admin'
        );
        restored = true;
      }

      if (restored) {
        saveStore(store);
      }

      res.json({
        ok: true,
        restored,
        counts: {
          pengajuan: store.desa_pencairan_2027.length,
          master_desa: store.master_desa_2027.length,
          riwayat: store.riwayat.length,
        },
      });
    }
  );

  // ============================================================
  // Per-account Notifications API
  // ============================================================
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const visible = store.notifications
      .filter((n) => isNotificationForUser(user, n))
      .slice(0, 100)
      .map((n) => toNotificationPublic(user, n));
    const unread_count = visible.filter((n) => !n.read).length;
    res.json({ items: visible, unread_count });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const notif = store.notifications.find((n) => n.id === req.params.id);
    if (!notif || !isNotificationForUser(user, notif)) {
      res.status(404).json({ error: 'Notifikasi tidak ditemukan.' });
      return;
    }
    if (!notif.read_by.includes(user.id)) {
      notif.read_by.push(user.id);
      saveStore(store);
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    let changed = false;
    for (const notif of store.notifications) {
      if (isNotificationForUser(user, notif) && !notif.read_by.includes(user.id)) {
        notif.read_by.push(user.id);
        changed = true;
      }
    }
    if (changed) saveStore(store);
    res.json({ ok: true });
  });

  // ============================================================
  // Inter-Role Chat API (strictly private between two roles unless public)
  // ============================================================
  app.get('/api/chat/messages', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const rawChannel = String(req.query.channel || 'public').trim().toLowerCase();
    const validChannels: ChatChannel[] = ['public', 'admin', 'pmd', 'kaban', 'pptk'];
    const channel: ChatChannel = validChannels.includes(rawChannel as ChatChannel)
      ? (rawChannel as ChatChannel)
      : 'public';

    if (channel !== 'public' && channel === user.role) {
      res.status(400).json({ error: 'Pilih peran lain untuk membuka percakapan privat.' });
      return;
    }

    const items = store.chat_messages
      .filter((m) => canUserReadChat(user, m) && chatChannelMatches(user.role, channel, m))
      .slice(-200);

    res.json({
      channel,
      items,
      unread_by_channel: computeUnreadChatByChannel(user),
      presence: getPresenceMap(),
    });
  });

  app.post('/api/chat/messages', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (!checkChatRateLimit(user.id)) {
      res.status(429).json({ error: 'Pengiriman pesan terlalu cepat. Tunggu sebentar.' });
      return;
    }
    const parsed = chatSendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pesan tidak valid.' });
      return;
    }

    const isPublic =
      parsed.data.visibility === 'public' || parsed.data.recipient_role === 'all';
    const recipientRole: UserRole | 'all' = isPublic ? 'all' : parsed.data.recipient_role;

    if (!isPublic && recipientRole === user.role) {
      res.status(400).json({ error: 'Tidak dapat mengirim pesan privat ke peran sendiri.' });
      return;
    }

    const senderDisplay = safeActorDisplay(user);
    const msg: ChatMessage = {
      id: generateId('msg'),
      visibility: isPublic ? 'public' : 'private',
      sender_id: user.id,
      sender_name: senderDisplay,
      sender_role: user.role,
      sender_is_delegate: Boolean(user.is_delegate),
      recipient_role: recipientRole,
      text: parsed.data.text,
      read_by_roles: [user.role],
      created_at: nowIso(),
    };

    store.chat_messages.push(msg);
    if (store.chat_messages.length > 2000) {
      store.chat_messages = store.chat_messages.slice(-2000);
    }

    // Create notification for recipients (excluding sender)
    const roleNameMap: Record<UserRole, string> = {
      admin: 'Super Admin',
      pmd: 'Operator PMD',
      kaban: 'Kepala Badan',
      pptk: 'PPTK BPKAD',
    };
    createAndBroadcastNotification({
      recipient_role: isPublic ? 'all' : recipientRole,
      exclude_user_id: user.id,
      title: isPublic
        ? `Pesan Publik dari ${roleNameMap[user.role]}`
        : `Pesan Privat dari ${roleNameMap[user.role]}`,
      message: `${senderDisplay}: ${msg.text.slice(0, 120)}${msg.text.length > 120 ? '…' : ''}`,
      category: 'chat',
      target_tab: 'chat',
    });

    saveStore(store);
    broadcastChatMessage(msg);

    res.status(201).json({
      message: msg,
      unread_by_channel: computeUnreadChatByChannel(user),
    });
  });

  app.post('/api/chat/read', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const parsed = chatReadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Channel tidak valid.' });
      return;
    }
    const channel = parsed.data.channel;
    let changed = false;
    for (const msg of store.chat_messages) {
      if (!canUserReadChat(user, msg)) continue;
      if (!chatChannelMatches(user.role, channel, msg)) continue;
      if (!msg.read_by_roles.includes(user.role)) {
        msg.read_by_roles.push(user.role);
        changed = true;
      }
    }
    if (changed) saveStore(store);
    res.json({
      ok: true,
      unread_by_channel: computeUnreadChatByChannel(user),
    });
  });

  // Unknown API route guard
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  return app;
}

async function start() {
  const app = buildApp();
  const server = http.createServer(app);
  attachWebSocketServer(server);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('./dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Pencairan Desa 2027 berjalan di http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Gagal memulai server:', err);
  process.exit(1);
});
