import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';

import {
  logEvent,
  maskContact,
  hashSecretValue,
  verifySecretValue,
  timingSafeStringEqual,
  hasEmailProvider,
  hasSmsProvider,
  getActiveEmailProvider,
  getRuntimeEnvStatus,
  deliverOtpCode,
  generateOtpCode,
  getClientIp,
  createRateLimiter,
  csrfOriginGuard,
  isAllowedOrigin,
  verifyFileSignature,
  isSafeHttpOrRelativeUrl,
} from './server/security.js';
import {
  initStorage,
  schedulePostgresPersist,
  flushStorage,
  markAccountRoleUpdated,
  readAccountRoleFromPostgres,
  closeStorage,
  pingStorage,
  getStorageStatus,
  persistMediaFile,
  getMediaFileFromPostgres,
  listPostgresMediaCount,
} from './server/storage.js';
import {
  SECURITY_QUESTIONS,
  normalizeEmailInput,
  normalizePhoneInput,
  normalizeSecurityAnswerInput,
} from './src/lib/securityQuestions.js';
import { createSafeProjectZip } from './server/zipExport.js';
import { seedCommunityData } from './server/seedCommunity.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.basename(__dirname) === 'dist-server' ? path.resolve(__dirname, '..') : __dirname;

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const DB_FILE = path.resolve(DATA_DIR, 'teenconn-db.json');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function loadSessionSecret(): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 32) return envSecret;
  if (IS_PROD) {
    logEvent('error', 'missing_session_secret', {
      message: 'SESSION_SECRET environment variable (32+ chars) is required when NODE_ENV=production.',
    });
    process.exit(1);
  }
  logEvent('warn', 'ephemeral_session_secret', {
    message: 'Using in-memory ephemeral session secret for non-production runtime.',
  });
  return crypto.randomBytes(32).toString('hex');
}
const SESSION_SECRET = loadSessionSecret();
const SESSION_COOKIE = 'tc_session';

function getCleanGeminiKey(): string {
  const raw = String(process.env.GEMINI_API_KEY || '').trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

let cachedGeminiKey = '';
let cachedGeminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const key = getCleanGeminiKey();
  if (!key) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== key) {
    cachedGeminiKey = key;
    cachedGeminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiClient;
}

// ------------------------------------------------------------
// Persistent Store (Atomic JSON DB)
// ------------------------------------------------------------
interface StoredAccount {
  uid: string;
  firstName?: string;
  lastName?: string;
  username: string;
  displayName: string;
  email?: string;
  phone?: string;
  birthDate: string;
  gender?: string;
  bio: string;
  link?: string;
  broadLocation: string;
  photoUrl: string;
  coverUrl: string;
  isPrivate: boolean;
  isVerified: boolean;
  role: 'super_admin' | 'admin' | 'moderator' | 'support' | 'member';
  status: 'active' | 'restricted' | 'suspended';
  interests: string[];
  contactsSynced: boolean;
  accountType?: string;
  heardFrom?: string;
  watchPreferences?: string[];
  onboardingDone?: boolean;
  birthdayGiftClaimedYear?: number;
  blockedIds?: string[];
  restrictedIds?: string[];
  hiddenWords?: string[];
  allowMentions?: 'everyone' | 'following' | 'none';
  allowMessageRequests?: boolean;
  showActiveStatus?: 'everyone' | 'friends' | 'nobody';
  showReadReceipts?: 'everyone' | 'friends' | 'nobody';
  showTypingIndicator?: 'everyone' | 'friends' | 'nobody';
  notificationPrefs?: Record<string, boolean>;
  freeAdsUsed?: number;
  deactivated?: boolean;
  passwordHash: string; // salt:hash (scrypt)
  securityQuestion?: string;
  securityAnswerHash?: string; // salt:hash (scrypt) — NEVER exposed
  securityQuestionUpdatedAt?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  tokenVersion?: number;
  storyArchiveEnabled?: boolean;
  personalizationEnabled?: boolean;
  engagementSignals?: {
    likedCategories: Record<string, number>;
    likedAuthorIds: Record<string, number>;
    watchedReelCategories: Record<string, number>;
    savedCategories: Record<string, number>;
    sharedCategories: Record<string, number>;
    hiddenIds: string[];
  };
  dailyGameVibeDate?: string;
  dailyGameVibePts?: number;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  vibeScore: number;
  vibeCreativity: number;
  vibeSocial: number;
  vibeConversations: number;
  vibeFaceOffs: number;
  vibeLive: number;
  lastShareRewardAt?: string;
  lastGameRewardAt?: string;
  gameStats?: {
    gamesPlayed: number;
    wins: number;
    gameVibeEarned: number;
    chessWins: number;
    chessRating: number;
    connect4Wins?: number;
    matrixBest?: number;
    driftBest: number;
  };
  lastActiveAt?: string;
  cookieConsent?: {
    essential: true;
    functional: boolean;
    analytics: boolean;
    personalization: boolean;
    updatedAt: string;
  };
  createdAt: string;
  updatedAt: string;
}

interface SessionRecord {
  id: string;
  uid: string;
  tokenVersion: number;
  deviceLabel: string;
  userAgent: string;
  ipHash: string;
  rememberMe: boolean;
  inactivityLimitMs: number;
  requirePasswordNextTime: boolean;
  locked: boolean;
  trustedResume?: boolean;
  expiresAt: number;
  lastActiveAt: number;
  createdAt: string;
  revokedAt?: string;
}

interface DBState {
  accounts: StoredAccount[];
  follows: Array<{ followerId: string; targetId: string; createdAt: string }>;
  posts: Array<Record<string, any>>;
  stories: Array<Record<string, any>>;
  moods: Array<Record<string, any>>;
  faceoffs: Array<Record<string, any>>;
  liveSessions: Array<Record<string, any>>;
  conversations: Array<Record<string, any>>;
  notifications: Array<Record<string, any>>;
  communities: Array<Record<string, any>>;
  challenges: Array<Record<string, any>>;
  events: Array<Record<string, any>>;
  memories: Array<Record<string, any>>;
  reports: Array<Record<string, any>>;
  announcements: Array<Record<string, any>>;
  auditLogs: Array<Record<string, any>>;
  aiThreads: Array<Record<string, any>>;
  moodPlaylists: Array<Record<string, any>>;
  adOrders: Array<Record<string, any>>;
  helpQuestions?: Array<Record<string, any>>;
  otpChallenges?: Array<{
    id: string;
    uid: string;
    purpose: 'signup' | 'login' | 'reset' | 'change_contact';
    channel: 'email' | 'phone';
    destination: string;
    codeHash: string;
    attempts: number;
    maxAttempts: number;
    expiresAt: number;
    lastSentAt: number;
    resendCount: number;
    consumed: boolean;
    createdAt: string;
  }>;
  securityEvents?: Array<{
    id: string;
    type:
      | 'registration_attempt'
      | 'registration_success'
      | 'registration_duplicate'
      | 'password_recovery_attempt'
      | 'password_recovery_failed'
      | 'password_recovery_locked'
      | 'password_reset_completed'
      | 'security_question_updated'
      | 'login_failed'
      | 'login_success';
    actorUid?: string;
    username?: string;
    maskedContact?: string;
    field?: string;
    summary: string;
    ipHash?: string;
    createdAt: string;
  }>;
  recoverySessions?: Array<{
    id: string;
    uid?: string;
    email?: string;
    identifierKey: string;
    isDecoy?: boolean;
    securityQuestion?: string;
    resetCodeHash?: string;
    attempts: number;
    maxAttempts: number;
    verified: boolean;
    resetTokenHash?: string;
    expiresAt: number;
    consumed: boolean;
    createdAt: string;
  }>;
  recoveryLockouts?: Record<string, { attempts: number; firstAttemptAt: number; lockedUntil: number }>;
  sessions?: SessionRecord[];
  settings: Record<string, any>;
}

const DEFAULT_SETTINGS = {
  appName: 'teenConn',
  tagline: 'Express yourself. Find your people. Grow together.',
  logoUrl: '',
  iconUrl: '',
  primaryColor: '#a3e635',
  secondaryColor: '#65a30d',
  radiusPreset: 'balanced',
  fontPreset: 'bricolage',
  maintenanceMode: false,
  announcementBanner: '',
  cookieNoticeText:
    'teenConn uses essential cookies for sign-in and security. Choose whether to allow optional functional, analytics, and personalization cookies.',
  hiddenModules: [] as string[],
  moduleLabels: {} as Record<string, string>,
  vibeRules: {
    post: 6,
    reel: 8,
    comment: 2,
    faceoff: 4,
    live: 5,
    mood: 3,
  },
  appVersion: '2.0.0',
  releaseNotes:
    'Persistent sessions & device manager, story archives, smart multi-field search, personalized discovery feed, auto-updating PWA, and safe project export.',
  publicAppUrl: 'https://ais-pre-sawujk5izy5ktgjphj2bfu-1059558555854.asia-east1.run.app',
  sessionConfig: {
    inactivityHours: 5,
    rememberMeDays: 14,
    allowPersistentLogin: true,
  },
  storageConfig: {
    storyExpiryHours: 24,
    defaultStoryArchiveEnabled: true,
    maxUploadMb: 25,
  },
  searchConfig: {
    enabled: true,
    includeBioAndInterests: true,
    includeStories: true,
    includeGroups: true,
  },
  recommendationConfig: {
    enabled: true,
    boostInterests: true,
    boostFollowing: true,
    boostEngagement: true,
    boostTrending: true,
  },
  pwaConfig: {
    autoCheckIntervalMinutes: 15,
    autoUpdatePrompt: true,
    allowShare: true,
  },
  updatedAt: new Date().toISOString(),
};

function createEmptyDB(): DBState {
  return {
    accounts: [],
    follows: [],
    posts: [],
    stories: [],
    moods: [],
    faceoffs: [],
    liveSessions: [],
    conversations: [],
    notifications: [],
    communities: [],
    challenges: [],
    events: [],
    memories: [],
    reports: [],
    announcements: [],
    auditLogs: [],
    aiThreads: [],
    moodPlaylists: [],
    adOrders: [],
    helpQuestions: [],
    otpChallenges: [],
    securityEvents: [],
    recoverySessions: [],
    recoveryLockouts: {},
    sessions: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

function loadDB(): DBState {
  try {
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
      return { ...createEmptyDB(), ...parsed, settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) } };
    }
  } catch (err) {
    console.warn('Could not read DB file, initializing fresh store:', err);
  }
  return createEmptyDB();
}

let db: DBState = loadDB();

function saveDB() {
  const storageStatus = getStorageStatus();
  if (storageStatus.db === 'postgres') {
    schedulePostgresPersist(db);
    return;
  }
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
}

// Safe, idempotent startup migration — preserves all existing user accounts and data
function migrateDB() {
  let changed = false;
  if (!Array.isArray(db.securityEvents)) {
    db.securityEvents = [];
    changed = true;
  }
  if (!Array.isArray(db.recoverySessions)) {
    db.recoverySessions = [];
    changed = true;
  }
  if (!db.recoveryLockouts || typeof db.recoveryLockouts !== 'object') {
    db.recoveryLockouts = {};
    changed = true;
  }
  if (!Array.isArray(db.sessions)) {
    db.sessions = [];
    changed = true;
  }
  // Ensure nested default settings objects stay populated without overwriting custom admin values
  for (const key of ['sessionConfig', 'storageConfig', 'searchConfig', 'recommendationConfig', 'pwaConfig'] as const) {
    const def = (DEFAULT_SETTINGS as any)[key];
    if (!db.settings[key] || typeof db.settings[key] !== 'object') {
      db.settings[key] = { ...def };
      changed = true;
    } else {
      const merged = { ...def, ...db.settings[key] };
      if (JSON.stringify(merged) !== JSON.stringify(db.settings[key])) {
        db.settings[key] = merged;
        changed = true;
      }
    }
  }
  for (const acc of db.accounts) {
    if (typeof acc.storyArchiveEnabled !== 'boolean') {
      acc.storyArchiveEnabled = true;
      changed = true;
    }
    if (typeof acc.personalizationEnabled !== 'boolean') {
      acc.personalizationEnabled = true;
      changed = true;
    }
    if (!acc.engagementSignals || typeof acc.engagementSignals !== 'object') {
      acc.engagementSignals = {
        likedCategories: {},
        likedAuthorIds: {},
        watchedReelCategories: {},
        savedCategories: {},
        sharedCategories: {},
        hiddenIds: [],
      };
      changed = true;
    }
    if (acc.email) {
      const normEmail = normalizeEmailInput(acc.email);
      if (normEmail !== acc.email) {
        acc.email = normEmail;
        changed = true;
      }
    }
    if (acc.phone) {
      const normPhone = normalizePhoneInput(acc.phone);
      if (normPhone !== acc.phone) {
        acc.phone = normPhone;
        changed = true;
      }
    }
    if (!acc.firstName && acc.displayName) {
      const parts = acc.displayName.trim().split(/\s+/);
      if (parts[0]) {
        acc.firstName = parts[0];
        if (!acc.lastName && parts.length > 1) {
          acc.lastName = parts.slice(1).join(' ');
        }
        changed = true;
      }
    }
  }
  if (changed) {
    saveDB();
    logEvent('info', 'db_migration_applied', { accountsCount: db.accounts.length });
  }
}
migrateDB();

// ------------------------------------------------------------
// Crypto & Session Helpers
// ------------------------------------------------------------
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  if (!password || !stored || typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || !/^[0-9a-f]+$/i.test(keyHex)) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, keyBuf.length || 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

const SERVER_BUILD_ID = crypto.createHash('sha256').update(`${DEFAULT_SETTINGS.appVersion}-${Date.now()}`).digest('hex').slice(0, 12);
let lastSessionSaveAt = 0;

function getSessionConfig() {
  const cfg = db.settings?.sessionConfig || DEFAULT_SETTINGS.sessionConfig;
  return {
    inactivityHours: Math.max(1, Math.min(72, Number(cfg.inactivityHours) || 5)),
    rememberMeDays: Math.max(1, Math.min(60, Number(cfg.rememberMeDays) || 14)),
    allowPersistentLogin: cfg.allowPersistentLogin !== false,
  };
}

function parseDeviceLabel(uaRaw?: string): string {
  const ua = String(uaRaw || '');
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  else if (/curl/i.test(ua)) browser = 'API Client';

  let os = 'Device';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  return `${browser} on ${os}`;
}

function pruneSessions() {
  if (!Array.isArray(db.sessions)) db.sessions = [];
  const now = Date.now();
  const cutoffRevoked = now - 7 * 24 * 3600 * 1000;
  db.sessions = db.sessions.filter((s) => {
    if (s.revokedAt) return new Date(s.revokedAt).getTime() > cutoffRevoked;
    return s.expiresAt > now;
  });
}

function signToken(uid: string, tokenVersion = 0, sid?: string, ttlMs?: number): string {
  const exp = Date.now() + (ttlMs ?? 14 * 24 * 3600 * 1000);
  const body: Record<string, any> = { uid, ver: tokenVersion, exp };
  if (sid) body.sid = sid;
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): { uid: string; ver: number; sid?: string; exp: number } | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    if (!decoded.uid || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) return null;
    return {
      uid: String(decoded.uid),
      ver: Number(decoded.ver || 0),
      sid: decoded.sid ? String(decoded.sid) : undefined,
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

function createUserSession(
  account: StoredAccount,
  req: Request,
  opts?: { rememberMe?: boolean; requirePasswordNextTime?: boolean }
): { session: SessionRecord; token: string; cookieMaxAgeSec: number | null } {
  pruneSessions();
  const cfg = getSessionConfig();
  const requirePasswordNextTime = Boolean(opts?.requirePasswordNextTime);
  const rememberMe = cfg.allowPersistentLogin && !requirePasswordNextTime && opts?.rememberMe !== false;
  const inactivityLimitMs = cfg.inactivityHours * 3600 * 1000;
  const ttlMs = rememberMe ? cfg.rememberMeDays * 24 * 3600 * 1000 : inactivityLimitMs;
  const now = Date.now();
  const ua = String(req.headers['user-agent'] || '').slice(0, 220);

  const session: SessionRecord = {
    id: `sess_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
    uid: account.uid,
    tokenVersion: account.tokenVersion || 0,
    deviceLabel: parseDeviceLabel(ua),
    userAgent: ua,
    ipHash: hashIpForLog(req),
    rememberMe,
    inactivityLimitMs,
    requirePasswordNextTime,
    locked: false,
    expiresAt: now + ttlMs,
    lastActiveAt: now,
    createdAt: new Date(now).toISOString(),
  };

  db.sessions = db.sessions || [];
  db.sessions.unshift(session);
  // Keep at most 25 active sessions per user
  const userSessions = db.sessions.filter((s) => s.uid === account.uid && !s.revokedAt);
  if (userSessions.length > 25) {
    for (const stale of userSessions.slice(25)) {
      stale.revokedAt = new Date(now).toISOString();
    }
  }

  const token = signToken(account.uid, account.tokenVersion || 0, session.id, ttlMs);
  const cookieMaxAgeSec = requirePasswordNextTime ? null : Math.floor(ttlMs / 1000);
  return { session, token, cookieMaxAgeSec };
}

function revokeAllUserSessions(uid: string, exceptSessionId?: string) {
  const nowIso = new Date().toISOString();
  for (const s of db.sessions || []) {
    if (s.uid === uid && !s.revokedAt && s.id !== exceptSessionId) {
      s.revokedAt = nowIso;
    }
  }
}

function sanitizeSession(s: SessionRecord, currentSid?: string) {
  return {
    id: s.id,
    deviceLabel: s.deviceLabel,
    rememberMe: s.rememberMe,
    requirePasswordNextTime: s.requirePasswordNextTime,
    locked: Boolean(s.locked),
    inactivityHours: Math.round((s.inactivityLimitMs / 3600000) * 10) / 10,
    lastActiveAt: new Date(s.lastActiveAt).toISOString(),
    expiresAt: new Date(s.expiresAt).toISOString(),
    createdAt: s.createdAt,
    isCurrent: Boolean(currentSid && s.id === currentSid),
  };
}

// Short-lived single-use WebSocket auth tickets (60s TTL)
const wsTickets = new Map<string, { uid: string; expiresAt: number }>();
function issueWsTicket(uid: string): string {
  const now = Date.now();
  for (const [k, v] of wsTickets.entries()) {
    if (v.expiresAt <= now) wsTickets.delete(k);
  }
  const ticket = crypto.randomBytes(24).toString('base64url');
  wsTickets.set(ticket, { uid, expiresAt: now + 60_000 });
  return ticket;
}
function consumeWsTicket(ticket: string): string | null {
  const entry = wsTickets.get(ticket);
  if (!entry) return null;
  wsTickets.delete(ticket);
  if (entry.expiresAt <= Date.now()) return null;
  return entry.uid;
}

function resolveSessionFromToken(
  token: string | null
): { user: StoredAccount; session: SessionRecord | null } | null {
  if (!token) return null;
  const decoded = verifyToken(token);
  if (!decoded) return null;
  const acc = db.accounts.find((a) => a.uid === decoded.uid) || null;
  if (!acc) return null;
  if (acc.status === 'suspended') return null;
  if (Number(acc.tokenVersion || 0) !== decoded.ver) return null;

  if (decoded.sid) {
    const sess = (db.sessions || []).find((s) => s.id === decoded.sid && s.uid === acc.uid);
    if (!sess || sess.revokedAt) return null;
    const now = Date.now();
    if (sess.expiresAt <= now) {
      sess.revokedAt = new Date(now).toISOString();
      return null;
    }
    // Enforce inactivity timeout for non-rememberMe sessions
    if (!sess.rememberMe && now - sess.lastActiveAt > sess.inactivityLimitMs) {
      sess.revokedAt = new Date(now).toISOString();
      return null;
    }
    // Sliding session refresh (avoid writing disk on every single asset ping)
    if (!sess.locked && now - sess.lastActiveAt > 60_000) {
      const cfg = getSessionConfig();
      sess.lastActiveAt = now;
      sess.expiresAt = now + (sess.rememberMe ? cfg.rememberMeDays * 24 * 3600 * 1000 : sess.inactivityLimitMs);
      if (now - lastSessionSaveAt > 120_000) {
        lastSessionSaveAt = now;
        try {
          saveDB();
        } catch {
          // ignore non-critical refresh flush error
        }
      }
    }
    return { user: acc, session: sess };
  }

  return { user: acc, session: null };
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  cookieHeader.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    map[k] = decodeURIComponent(v);
  });
  return map;
}

function setSessionCookie(res: Response, token: string, req?: Request, maxAgeSec: number | null = 14 * 24 * 3600) {
  const isSecure = !req || req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = isSecure
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';
  const maxAgePart = maxAgeSec === null ? '' : `; Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`;
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${attrs}${maxAgePart}`);
}

function clearSessionCookie(res: Response, req?: Request) {
  const isSecure = !req || req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = isSecure
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${attrs}; Max-Age=0`);
}

function isTodayBirthday(birthDate?: string): boolean {
  if (!birthDate) return false;
  const parts = birthDate.split('-');
  if (parts.length < 3) return false;
  const now = new Date();
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  return m === now.getMonth() + 1 && d === now.getDate();
}

function areMutualFriends(uidA: string, uidB: string): boolean {
  if (!uidA || !uidB || uidA === uidB) return true;
  const aFollowsB = db.follows.some((f) => f.followerId === uidA && f.targetId === uidB);
  const bFollowsA = db.follows.some((f) => f.followerId === uidB && f.targetId === uidA);
  return aFollowsB && bFollowsA;
}

function canViewerSeePrivacy(
  owner: StoredAccount,
  viewerUid: string | undefined,
  settingKey: 'showActiveStatus' | 'showReadReceipts' | 'showTypingIndicator'
): boolean {
  if (!viewerUid || viewerUid === owner.uid) return true;
  const pref = owner[settingKey] || 'everyone';
  if (pref === 'nobody') return false;
  if (pref === 'friends') return areMutualFriends(owner.uid, viewerUid);
  return true;
}

function sanitizeAccount(acc: StoredAccount, includePrivate = false, viewerUid?: string) {
  const canSeeActive = includePrivate || canViewerSeePrivacy(acc, viewerUid, 'showActiveStatus');
  const pub: Record<string, any> = {
    uid: acc.uid,
    displayName: acc.displayName,
    username: acc.username,
    bio: acc.bio || '',
    link: acc.link || '',
    broadLocation: acc.broadLocation || '',
    photoUrl: acc.photoUrl || '',
    coverUrl: acc.coverUrl || '',
    isPrivate: Boolean(acc.isPrivate),
    isVerified: Boolean(acc.isVerified),
    role: acc.role,
    status: acc.status,
    interests: acc.interests || [],
    contactsSynced: Boolean(acc.contactsSynced),
    accountType: acc.accountType || 'other',
    isBirthday: isTodayBirthday(acc.birthDate),
    followersCount: acc.followersCount || 0,
    followingCount: acc.followingCount || 0,
    postsCount: acc.postsCount || 0,
    vibeScore: acc.vibeScore || 0,
    vibeCreativity: acc.vibeCreativity || 0,
    vibeSocial: acc.vibeSocial || 0,
    vibeConversations: acc.vibeConversations || 0,
    vibeFaceOffs: acc.vibeFaceOffs || 0,
    vibeLive: acc.vibeLive || 0,
    gameStats: acc.gameStats || {
      gamesPlayed: 0,
      wins: 0,
      gameVibeEarned: 0,
      chessWins: 0,
      chessRating: 1200,
      connect4Wins: 0,
      matrixBest: 0,
      driftBest: 0,
    },
    lastActiveAt: canSeeActive ? acc.lastActiveAt || acc.updatedAt || acc.createdAt : undefined,
    isOnline: canSeeActive
      ? acc.lastActiveAt
        ? Date.now() - new Date(acc.lastActiveAt).getTime() < 3 * 60 * 1000
        : false
      : false,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  };
  if (includePrivate) {
    pub.firstName = acc.firstName || '';
    pub.lastName = acc.lastName || '';
    pub.email = acc.email || '';
    pub.phone = acc.phone || '';
    pub.emailVerified = Boolean(acc.emailVerified);
    pub.phoneVerified = Boolean(acc.phoneVerified);
    pub.hasSecurityQuestion = Boolean(acc.securityQuestion && acc.securityAnswerHash);
    pub.securityQuestion = acc.securityQuestion || '';
    pub.securityQuestionUpdatedAt = acc.securityQuestionUpdatedAt || '';
    pub.birthDate = acc.birthDate || '';
    pub.gender = acc.gender || '';
    pub.heardFrom = acc.heardFrom || '';
    pub.watchPreferences = acc.watchPreferences || [];
    pub.onboardingDone = Boolean(acc.onboardingDone);
    pub.birthdayGiftClaimedYear = acc.birthdayGiftClaimedYear || 0;
    pub.blockedIds = acc.blockedIds || [];
    pub.restrictedIds = acc.restrictedIds || [];
    pub.hiddenWords = acc.hiddenWords || [];
    pub.allowMentions = acc.allowMentions || 'everyone';
    pub.allowMessageRequests = acc.allowMessageRequests !== false;
    pub.showActiveStatus = acc.showActiveStatus || 'everyone';
    pub.showReadReceipts = acc.showReadReceipts || 'everyone';
    pub.showTypingIndicator = acc.showTypingIndicator || 'everyone';
    pub.notificationPrefs = acc.notificationPrefs || {
      likes: true,
      comments: true,
      mentions: true,
      messages: true,
      birthdays: true,
      news: true,
    };
    pub.freeAdsUsed = acc.freeAdsUsed || 0;
    pub.deactivated = Boolean(acc.deactivated);
    pub.storyArchiveEnabled = acc.storyArchiveEnabled !== false;
    pub.personalizationEnabled = acc.personalizationEnabled !== false;
    pub.cookieConsent = acc.cookieConsent;
  }
  return pub;
}

function extractRequestToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE] || null;
}

function getSessionContext(req: Request): { user: StoredAccount; session: SessionRecord | null } | null {
  return resolveSessionFromToken(extractRequestToken(req));
}

function getSessionUser(req: Request): StoredAccount | null {
  return getSessionContext(req)?.user || null;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const ctx = getSessionContext(req);
  if (!ctx) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  if (ctx.session?.locked) {
    res.status(423).json({ error: 'Your app session is locked. Enter your password to unlock.', locked: true });
    return;
  }
  ctx.user.lastActiveAt = new Date().toISOString();
  (req as any).user = ctx.user;
  (req as any).session = ctx.session;
  next();
}

function isAdminUser(u: StoredAccount): boolean {
  return ['super_admin', 'admin', 'moderator', 'support'].includes(u.role);
}

async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const ctx = getSessionContext(req);
  if (!ctx) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  await syncAccountRoleFromPg(ctx.user);
  if (!isAdminUser(ctx.user)) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  if (ctx.session?.locked) {
    res.status(423).json({ error: 'Session is locked. Unlock with your password first.', locked: true });
    return;
  }
  (req as any).user = ctx.user;
  (req as any).session = ctx.session;
  next();
}

function addVibe(uid: string, dim: 'creativity' | 'social' | 'conversations' | 'faceoffs' | 'live', pts?: number) {
  const acc = db.accounts.find((a) => a.uid === uid);
  if (!acc) return;
  const rulePts = Number(pts ?? db.settings?.vibeRules?.[dim === 'faceoffs' ? 'faceoff' : dim === 'creativity' ? 'post' : dim === 'conversations' ? 'comment' : 'live'] ?? 4);
  acc.vibeScore = (acc.vibeScore || 0) + rulePts;
  if (dim === 'creativity') acc.vibeCreativity = (acc.vibeCreativity || 0) + rulePts;
  if (dim === 'social') acc.vibeSocial = (acc.vibeSocial || 0) + rulePts;
  if (dim === 'conversations') acc.vibeConversations = (acc.vibeConversations || 0) + rulePts;
  if (dim === 'faceoffs') acc.vibeFaceOffs = (acc.vibeFaceOffs || 0) + rulePts;
  if (dim === 'live') acc.vibeLive = (acc.vibeLive || 0) + rulePts;
}

function pushNotification(recipientId: string, actor: StoredAccount, type: string, message: string, targetId?: string) {
  if (recipientId === actor.uid) return;
  db.notifications.unshift({
    id: `nt_${crypto.randomUUID()}`,
    recipientId,
    actorId: actor.uid,
    actorName: actor.displayName,
    type,
    message,
    targetId: targetId || '',
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 500) db.notifications = db.notifications.slice(0, 500);
}

function pushAudit(actor: StoredAccount, action: string, targetType: string, targetId = '', details = '') {
  db.auditLogs.unshift({
    id: `au_${crypto.randomUUID()}`,
    actorId: actor.uid,
    actorEmail: actor.email || actor.username,
    action,
    targetType,
    targetId,
    details,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) db.auditLogs = db.auditLogs.slice(0, 500);
}

function hashIdentifierForKey(raw: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(String(raw || '').toLowerCase()).digest('hex').slice(0, 24);
}

function hashIpForLog(req: Request): string {
  return crypto.createHash('sha256').update(getClientIp(req)).digest('hex').slice(0, 12);
}

type SecurityEventType =
  | 'registration_attempt'
  | 'registration_success'
  | 'registration_duplicate'
  | 'password_recovery_attempt'
  | 'password_recovery_failed'
  | 'password_recovery_locked'
  | 'password_reset_completed'
  | 'security_question_updated'
  | 'login_failed'
  | 'login_success';

function pushSecurityEvent(
  req: Request,
  type: SecurityEventType,
  opts: {
    actorUid?: string;
    username?: string;
    maskedContact?: string;
    field?: string;
    summary: string;
  }
) {
  db.securityEvents = db.securityEvents || [];
  db.securityEvents.unshift({
    id: `se_${crypto.randomUUID()}`,
    type,
    actorUid: opts.actorUid,
    username: opts.username,
    maskedContact: opts.maskedContact,
    field: opts.field,
    summary: opts.summary,
    ipHash: hashIpForLog(req),
    createdAt: new Date().toISOString(),
  });
  if (db.securityEvents.length > 1000) db.securityEvents = db.securityEvents.slice(0, 1000);
}

function getSecuritySummary() {
  const events = db.securityEvents || [];
  const count = (t: SecurityEventType) => events.filter((e) => e.type === t).length;
  return {
    registrationAttempts: count('registration_attempt'),
    successfulRegistrations: count('registration_success'),
    duplicateAttempts: count('registration_duplicate'),
    recoveryAttempts: count('password_recovery_attempt'),
    failedRecoveries: count('password_recovery_failed'),
    recoveryLockouts: count('password_recovery_locked'),
    completedResets: count('password_reset_completed'),
    failedLogins: count('login_failed'),
  };
}

// ------------------------------------------------------------
// Express App
// ------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const generalLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 240,
  keyPrefix: 'api',
});
const authLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 40,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});
const recoveryLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 15,
  keyPrefix: 'recovery',
  message: 'Too many password recovery attempts. Please wait 15 minutes and try again.',
});
const otpLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 20,
  keyPrefix: 'otp',
  message: 'Too many requests. Please wait before trying again.',
});
const uploadLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 40,
  keyPrefix: 'upload',
  message: 'Upload limit reached. Please wait a moment and try again.',
});
const aiLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 25,
  keyPrefix: 'ai',
  message: 'Ask Vox request limit reached. Please try again shortly.',
});

app.use((req: Request, res: Response, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Strict CORS allowlist (never wildcard '*' with credentials)
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && isAllowedOrigin(origin, host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.path === '/sw.js' || req.path === '/dev-sw.js' || req.path === '/manifest.webmanifest') {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Service-Worker-Allowed', '/');
  }
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});
app.use(express.json({ limit: '14mb' }));
app.use('/api', generalLimiter, csrfOriginGuard);

app.get('/api/health', async (_req: Request, res: Response) => {
  const dbHealthy = await pingStorage();
  const storage = getStorageStatus();
  res.status(dbHealthy ? 200 : 503).json({
    ok: dbHealthy,
    db: storage.db,
    dbHealthy,
    dbConfigured: storage.dbConfigured,
    media: storage.media,
    s3Configured: storage.s3Configured,
    aiConfigured: Boolean(getCleanGeminiKey()),
    emailConfigured: hasEmailProvider(),
    emailProvider: getActiveEmailProvider(),
    smsConfigured: hasSmsProvider(),
    turnConfigured: Boolean(process.env.TURN_URL && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL),
    service: 'teenConn',
    version: db.settings?.appVersion || DEFAULT_SETTINGS.appVersion,
  });
});

app.get('/api/rtc-config', requireAuth, (_req: Request, res: Response) => {
  const iceServers: Array<Record<string, any>> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];
  const turnUrl = (process.env.TURN_URL || '').trim();
  const turnUsername = (process.env.TURN_USERNAME || '').trim();
  const turnCredential = (process.env.TURN_CREDENTIAL || '').trim();
  if (turnUrl) {
    const urls = turnUrl
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      iceServers.push({
        urls: urls.length === 1 ? urls[0] : urls,
        ...(turnUsername ? { username: turnUsername } : {}),
        ...(turnCredential ? { credential: turnCredential } : {}),
      });
    }
  }
  res.json({
    iceServers,
    turnConfigured: Boolean(turnUrl),
  });
});

app.get('/api/app/version', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    version: db.settings?.appVersion || DEFAULT_SETTINGS.appVersion,
    buildId: SERVER_BUILD_ID,
    updatedAt: db.settings?.updatedAt || new Date().toISOString(),
    releaseNotes: db.settings?.releaseNotes || DEFAULT_SETTINGS.releaseNotes,
    publicAppUrl: db.settings?.publicAppUrl || DEFAULT_SETTINGS.publicAppUrl,
    pwaConfig: db.settings?.pwaConfig || DEFAULT_SETTINGS.pwaConfig,
  });
});

// ------------------------------------------------------------
// Auth Routes (Direct Registration + Security-Question Recovery)
// ------------------------------------------------------------
const SECURITY_QUESTION_SET = new Set<string>(SECURITY_QUESTIONS);
const DECOY_ANSWER_HASH = hashSecretValue('__teenconn_decoy_never_matches__');
const RECOVERY_TTL_MS = 10 * 60_000; // 10 minutes
const RECOVERY_LOCKOUT_WINDOW_MS = 30 * 60_000; // 30 minutes
const RECOVERY_LOCKOUT_DURATION_MS = 15 * 60_000; // 15 minutes
const RECOVERY_MAX_FAILED_ATTEMPTS = 5;

const signupSchema = z
  .object({
    firstName: z.string().trim().min(1).max(40),
    lastName: z.string().trim().min(1).max(40),
    displayName: z.string().trim().min(1).max(60).optional(),
    username: z.string().trim().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/),
    email: z.string().trim().email().max(150),
    phone: z.string().trim().min(7).max(40),
    birthDate: z.string().min(8).max(20),
    password: z.string().min(6).max(128),
    confirmPassword: z.string().min(6).max(128),
    securityQuestion: z.string().trim().min(5).max(200),
    securityAnswer: z.string().trim().min(2).max(120),
    gender: z.string().max(30).optional(),
    bio: z.string().max(300).optional(),
    broadLocation: z.string().max(60).optional(),
    photoUrl: z.string().max(600).optional(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

function pruneRecoveryState() {
  const now = Date.now();
  db.recoverySessions = (db.recoverySessions || []).filter(
    (s) => !s.consumed && s.expiresAt > now - 60_000
  );
  if (db.recoverySessions.length > 500) {
    db.recoverySessions = db.recoverySessions.slice(-500);
  }
  const lockouts = db.recoveryLockouts || {};
  for (const [key, entry] of Object.entries(lockouts)) {
    if (entry.lockedUntil < now && now - entry.firstAttemptAt > RECOVERY_LOCKOUT_WINDOW_MS) {
      delete lockouts[key];
    }
  }
  db.recoveryLockouts = lockouts;
}

function getActiveLockoutRemainingSec(keys: string[]): number {
  const now = Date.now();
  const lockouts = db.recoveryLockouts || {};
  let maxWait = 0;
  for (const key of keys) {
    const entry = lockouts[key];
    if (entry && entry.lockedUntil > now) {
      maxWait = Math.max(maxWait, Math.ceil((entry.lockedUntil - now) / 1000));
    }
  }
  return maxWait;
}

function recordFailedRecoveryLockout(keys: string[]): boolean {
  const now = Date.now();
  db.recoveryLockouts = db.recoveryLockouts || {};
  let triggeredLockout = false;
  for (const key of keys) {
    const current = db.recoveryLockouts[key];
    if (!current || now - current.firstAttemptAt > RECOVERY_LOCKOUT_WINDOW_MS) {
      db.recoveryLockouts[key] = { attempts: 1, firstAttemptAt: now, lockedUntil: 0 };
    } else {
      current.attempts += 1;
      if (current.attempts >= RECOVERY_MAX_FAILED_ATTEMPTS) {
        current.lockedUntil = now + RECOVERY_LOCKOUT_DURATION_MS;
        triggeredLockout = true;
      }
    }
  }
  return triggeredLockout;
}

function clearRecoveryLockouts(keys: string[]) {
  if (!db.recoveryLockouts) return;
  for (const key of keys) {
    delete db.recoveryLockouts[key];
  }
}

function getDeterministicDecoyQuestion(identifierKey: string): string {
  const idx = parseInt(identifierKey.slice(0, 8), 16) % SECURITY_QUESTIONS.length;
  return SECURITY_QUESTIONS[Number.isFinite(idx) ? idx : 0];
}

function findAccountByIdentifier(identifier: string): StoredAccount | undefined {
  const raw = String(identifier || '').trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  const handleLower = lower.replace(/^@+/, '').trim();
  const normEmail = normalizeEmailInput(raw);
  const cleanPhone = normalizePhoneInput(raw);
  const digitsOnly = cleanPhone.replace(/\+/g, '');
  return db.accounts.find((a) => {
    const accUser = String(a.username || '').trim().toLowerCase().replace(/^@+/, '');
    if (accUser && (accUser === lower || accUser === handleLower)) return true;
    if (normEmail && a.email && normalizeEmailInput(a.email) === normEmail) return true;
    if (digitsOnly.length >= 7 && a.phone) {
      const accPhone = normalizePhoneInput(a.phone);
      if (accPhone === cleanPhone || accPhone.replace(/\+/g, '') === digitsOnly) return true;
    }
    return false;
  });
}

function findDuplicateRegistrationField(opts: {
  username: string;
  email: string;
  phone: string;
  excludeUid?: string;
}): { field: 'username' | 'email' | 'phone'; message: string } | null {
  const normUsername = opts.username.toLowerCase();
  const normEmail = normalizeEmailInput(opts.email);
  const normPhone = normalizePhoneInput(opts.phone);
  const phoneDigits = normPhone.replace(/\+/g, '');

  for (const acc of db.accounts) {
    if (opts.excludeUid && acc.uid === opts.excludeUid) continue;
    if (acc.username.toLowerCase() === normUsername) {
      return { field: 'username', message: 'This username is already taken.' };
    }
    if (normEmail && acc.email && normalizeEmailInput(acc.email) === normEmail) {
      return { field: 'email', message: 'This email address is already registered.' };
    }
    if (phoneDigits.length >= 7 && acc.phone) {
      const existingPhone = normalizePhoneInput(acc.phone);
      if (existingPhone === normPhone || existingPhone.replace(/\+/g, '') === phoneDigits) {
        return { field: 'phone', message: 'This phone number is already associated with another account.' };
      }
    }
  }
  return null;
}

// Fast field-level duplicate check for immediate registration UX
app.post('/api/auth/check-availability', authLimiter, (req: Request, res: Response) => {
  const field = String(req.body?.field || '').trim();
  const rawValue = String(req.body?.value || '').trim();
  if (!['username', 'email', 'phone'].includes(field) || !rawValue) {
    res.status(400).json({ error: 'Provide a valid field and value to check.' });
    return;
  }

  if (field === 'username') {
    const clean = rawValue.toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) {
      res.json({ available: false, field: 'username', message: 'Use 3–30 letters, numbers, or underscores.' });
      return;
    }
    const taken = db.accounts.some((a) => a.username.toLowerCase() === clean);
    res.json({
      available: !taken,
      field: 'username',
      message: taken ? 'This username is already taken.' : 'Username is available.',
    });
    return;
  }

  if (field === 'email') {
    const clean = normalizeEmailInput(rawValue);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      res.json({ available: false, field: 'email', message: 'Enter a valid email address.' });
      return;
    }
    const taken = db.accounts.some((a) => a.email && normalizeEmailInput(a.email) === clean);
    res.json({
      available: !taken,
      field: 'email',
      message: taken ? 'This email address is already registered.' : 'Email address is available.',
    });
    return;
  }

  const cleanPhone = normalizePhoneInput(rawValue);
  const digits = cleanPhone.replace(/\+/g, '');
  if (digits.length < 7 || digits.length > 20) {
    res.json({ available: false, field: 'phone', message: 'Enter a valid phone number.' });
    return;
  }
  const taken = db.accounts.some((a) => {
    if (!a.phone) return false;
    const ep = normalizePhoneInput(a.phone);
    return ep === cleanPhone || ep.replace(/\+/g, '') === digits;
  });
  res.json({
    available: !taken,
    field: 'phone',
    message: taken ? 'This phone number is already associated with another account.' : 'Phone number is available.',
  });
});

app.get('/api/auth/security-questions', (_req: Request, res: Response) => {
  res.json({ questions: SECURITY_QUESTIONS });
});

app.post('/api/auth/signup', authLimiter, (req: Request, res: Response) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const issueField = String(firstIssue?.path?.[0] || '');
    let msg = 'Please complete all required registration fields accurately.';
    if (issueField === 'confirmPassword') msg = 'Passwords do not match.';
    else if (issueField === 'email') msg = 'Please enter a valid email address.';
    else if (issueField === 'phone') msg = 'Please enter a valid phone number (at least 7 digits).';
    else if (issueField === 'username') msg = 'Username must be 3–30 letters, numbers, or underscores.';
    else if (issueField === 'password') msg = 'Password must be at least 6 characters.';
    else if (issueField === 'firstName') msg = 'First name is required.';
    else if (issueField === 'lastName') msg = 'Last name is required.';
    else if (issueField === 'securityQuestion') msg = 'Please select a security question.';
    else if (issueField === 'securityAnswer') msg = 'Please enter a security answer (at least 2 characters).';
    res.status(400).json({ error: msg, field: issueField || undefined });
    return;
  }

  const firstName = parsed.data.firstName.trim();
  const lastName = parsed.data.lastName.trim();
  const username = parsed.data.username.trim().toLowerCase();
  const email = normalizeEmailInput(parsed.data.email);
  const phone = normalizePhoneInput(parsed.data.phone);
  const phoneDigits = phone.replace(/\+/g, '');

  if (phoneDigits.length < 7 || phoneDigits.length > 20) {
    res.status(400).json({ error: 'Please enter a valid phone number.', field: 'phone' });
    return;
  }

  const rawSecQ = parsed.data.securityQuestion.trim();
  const normalizedAnswer = normalizeSecurityAnswerInput(parsed.data.securityAnswer);
  if (!SECURITY_QUESTION_SET.has(rawSecQ)) {
    res.status(400).json({ error: 'Please choose one of the provided security questions.', field: 'securityQuestion' });
    return;
  }
  if (normalizedAnswer.length < 2) {
    res.status(400).json({ error: 'Please enter a security answer of at least 2 characters.', field: 'securityAnswer' });
    return;
  }

  // Age check (>= 13 years old for teenConn safety)
  const dob = new Date(parsed.data.birthDate);
  if (Number.isNaN(dob.getTime())) {
    res.status(400).json({ error: 'Please enter a valid date of birth.', field: 'birthDate' });
    return;
  }
  const ageMs = Date.now() - dob.getTime();
  const ageYears = ageMs / (365.25 * 24 * 3600 * 1000);
  if (ageYears < 13) {
    res.status(403).json({ error: 'You must be at least 13 years old to create a teenConn account.', field: 'birthDate' });
    return;
  }

  const photoUrl = parsed.data.photoUrl?.trim() || '';
  if (photoUrl && !isSafeHttpOrRelativeUrl(photoUrl)) {
    res.status(400).json({ error: 'Invalid profile photo URL.' });
    return;
  }

  // Log registration attempt (no password or security answer!)
  pushSecurityEvent(req, 'registration_attempt', {
    username,
    maskedContact: maskContact('email', email),
    summary: `Registration attempt for @${username}`,
  });

  // Synchronous atomic duplicate check + insert (no await between check and write prevents race duplicates)
  const duplicate = findDuplicateRegistrationField({ username, email, phone });
  if (duplicate) {
    pushSecurityEvent(req, 'registration_duplicate', {
      username,
      maskedContact: duplicate.field === 'phone' ? maskContact('phone', phone) : maskContact('email', email),
      field: duplicate.field,
      summary: `Duplicate ${duplicate.field} rejected during signup (@${username})`,
    });
    saveDB();
    logEvent('info', 'registration_duplicate_rejected', { field: duplicate.field, username });
    res.status(409).json({ error: duplicate.message, field: duplicate.field });
    return;
  }

  const now = new Date().toISOString();
  const displayName = (parsed.data.displayName?.trim() || `${firstName} ${lastName}`.trim()).slice(0, 60);

  // Never auto-promote public registrants to super_admin; use POST /api/auth/claim-admin with ADMIN_BOOTSTRAP_SECRET.
  const account: StoredAccount = {
    uid: `u_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    firstName,
    lastName,
    username,
    displayName,
    email,
    phone,
    emailVerified: false,
    phoneVerified: false,
    tokenVersion: 0,
    birthDate: parsed.data.birthDate,
    gender: parsed.data.gender?.trim() || '',
    bio: parsed.data.bio?.trim() || '',
    broadLocation: parsed.data.broadLocation?.trim() || '',
    photoUrl,
    coverUrl: '',
    isPrivate: false,
    isVerified: false,
    role: 'member',
    status: 'active',
    interests: [],
    contactsSynced: false,
    passwordHash: hashPassword(parsed.data.password),
    ...(rawSecQ && normalizedAnswer.length >= 2
      ? {
          securityQuestion: rawSecQ,
          securityAnswerHash: hashSecretValue(normalizedAnswer),
          securityQuestionUpdatedAt: now,
        }
      : {}),
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    vibeScore: 0,
    vibeCreativity: 0,
    vibeSocial: 0,
    vibeConversations: 0,
    vibeFaceOffs: 0,
    vibeLive: 0,
    createdAt: now,
    updatedAt: now,
  };

  db.accounts.push(account);
  pushSecurityEvent(req, 'registration_success', {
    actorUid: account.uid,
    username: account.username,
    maskedContact: maskContact('email', email),
    summary: `Account created for @${account.username}`,
  });
  saveDB();

  const { session, token, cookieMaxAgeSec } = createUserSession(account, req, {
    rememberMe: true,
    requirePasswordNextTime: false,
  });
  saveDB();

  setSessionCookie(res, token, req, cookieMaxAgeSec);
  logEvent('info', 'registration_success', { uid: account.uid, username: account.username });
  res.status(201).json({
    token,
    user: sanitizeAccount(account, true),
    session: sanitizeSession(session, session.id),
    isNewAccount: true,
  });
});

const VALID_ROLES = new Set(['super_admin', 'admin', 'moderator', 'support', 'member']);

async function syncAccountRoleFromPg(account: StoredAccount): Promise<void> {
  const dbRole = await readAccountRoleFromPostgres(account.uid);
  if (dbRole && VALID_ROLES.has(dbRole) && dbRole !== account.role) {
    account.role = dbRole as StoredAccount['role'];
    account.updatedAt = new Date().toISOString();
    logEvent('info', 'account_role_synced_from_postgres', { uid: account.uid, role: dbRole });
  }
}

app.post('/api/auth/login', authLimiter, async (req: Request, res: Response) => {
  try {
    const identifier = String(req.body?.identifier || '').trim();
    const password = String(req.body?.password || '');
    const rememberMe = req.body?.rememberMe !== false;
    const requirePasswordNextTime = Boolean(req.body?.requirePasswordNextTime);
    if (!identifier || !password) {
      res.status(400).json({ error: 'Enter your username, email, or phone and password.' });
      return;
    }

    const storageStatus = getStorageStatus();
    if (storageStatus.db === 'postgres' && !storageStatus.dbHealthy) {
      res.status(503).json({
        error: 'Database is temporarily unavailable. Please try again in a moment.',
        code: 'DB_UNAVAILABLE',
      });
      return;
    }

    const account = findAccountByIdentifier(identifier);
    if (!account) {
      pushSecurityEvent(req, 'login_failed', {
        maskedContact: identifier.includes('@') ? maskContact('email', identifier) : identifier.slice(0, 20),
        summary: 'Failed login attempt (account not found)',
      });
      saveDB();
      res.status(401).json({ error: 'Invalid credentials. Please check and try again.' });
      return;
    }
    if (!verifyPassword(password, account.passwordHash)) {
      pushSecurityEvent(req, 'login_failed', {
        actorUid: account.uid,
        username: account.username,
        maskedContact: identifier.includes('@') ? maskContact('email', identifier) : identifier.slice(0, 20),
        summary: `Failed login attempt (incorrect password for @${account.username})`,
      });
      saveDB();
      res.status(401).json({ error: 'Invalid credentials. Please check and try again.' });
      return;
    }
    if (account.status === 'suspended') {
      res.status(403).json({ error: 'This account is suspended. Contact teenConn support.' });
      return;
    }

    await syncAccountRoleFromPg(account);
    if (account.deactivated) account.deactivated = false;
    account.lastActiveAt = new Date().toISOString();
    account.updatedAt = account.lastActiveAt;
    const { session, token, cookieMaxAgeSec } = createUserSession(account, req, {
      rememberMe,
      requirePasswordNextTime,
    });
    session.trustedResume = false;
    pushSecurityEvent(req, 'login_success', {
      actorUid: account.uid,
      username: account.username,
      summary: `Successful login for @${account.username} (${session.deviceLabel})`,
    });
    saveDB();

    setSessionCookie(res, token, req, cookieMaxAgeSec);
    logEvent('info', 'login_success', { uid: account.uid, username: account.username });
    res.json({
      token,
      user: sanitizeAccount(account, true),
      session: sanitizeSession(session, session.id),
    });
  } catch (err) {
    logEvent('error', 'login_unexpected_error', { reason: (err as Error)?.message });
    res.status(500).json({
      error: 'A server error occurred while signing in. Please try again shortly.',
      code: 'SERVER_ERROR',
    });
  }
});

// Retired email/SMS OTP endpoints — kept explicitly as 410 Gone so stale clients get a clear response
app.post('/api/auth/verify-otp', (_req: Request, res: Response) => {
  res.status(410).json({
    error: 'Email OTP verification is no longer required. Sign in directly with your password.',
  });
});

app.post('/api/auth/resend-otp', (_req: Request, res: Response) => {
  res.status(410).json({
    error: 'Email OTP verification is no longer required.',
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const keepTrustedDevice = Boolean(req.body?.keepTrustedDevice);
  const ctx = getSessionContext(req);
  if (keepTrustedDevice && ctx?.session) {
    ctx.session.trustedResume = true;
    ctx.session.requirePasswordNextTime = false;
    ctx.session.locked = false;
    ctx.session.lastActiveAt = Date.now();
    const cfg = getSessionConfig();
    const ttlMs = Math.max(cfg.rememberMeDays, 7) * 24 * 3600 * 1000;
    ctx.session.expiresAt = Date.now() + ttlMs;
    const token = signToken(ctx.user.uid, ctx.user.tokenVersion || 0, ctx.session.id, ttlMs);
    saveDB();
    setSessionCookie(res, token, req, Math.floor(ttlMs / 1000));
    res.json({ ok: true, mode: 'remembered', username: ctx.user.username });
    return;
  }
  if (ctx?.session) {
    ctx.session.revokedAt = new Date().toISOString();
    ctx.session.trustedResume = false;
    saveDB();
  }
  clearSessionCookie(res, req);
  res.json({ ok: true, mode: 'revoked' });
});

app.post('/api/auth/resume-saved', authLimiter, (req: Request, res: Response) => {
  const ctx = getSessionContext(req);
  if (!ctx || !ctx.session || ctx.session.revokedAt || ctx.session.requirePasswordNextTime || ctx.session.locked) {
    clearSessionCookie(res, req);
    res.status(401).json({ error: 'Your saved login session has expired. Please sign in with your password.' });
    return;
  }
  ctx.session.trustedResume = false;
  ctx.session.lastActiveAt = Date.now();
  const cfg = getSessionConfig();
  const ttlMs = ctx.session.rememberMe
    ? cfg.rememberMeDays * 24 * 3600 * 1000
    : ctx.session.inactivityLimitMs;
  ctx.session.expiresAt = Date.now() + ttlMs;
  const token = signToken(ctx.user.uid, ctx.user.tokenVersion || 0, ctx.session.id, ttlMs);
  saveDB();
  setSessionCookie(res, token, req, Math.floor(ttlMs / 1000));
  res.json({
    ok: true,
    token,
    user: sanitizeAccount(ctx.user, true),
    session: sanitizeSession(ctx.session, ctx.session.id),
  });
});

// Step 1 of Self-Service Password Recovery (Security Question — NO email or admin required)
app.post('/api/auth/forgot-password', recoveryLimiter, (req: Request, res: Response) => {
  pruneRecoveryState();
  const rawIdentifier = String(req.body?.identifier || req.body?.email || '').trim();
  if (!rawIdentifier || rawIdentifier.length < 3) {
    res.status(400).json({ error: 'Enter your username, email, or phone number.' });
    return;
  }

  const identifierKey = hashIdentifierForKey(rawIdentifier.toLowerCase());
  const ipKey = `ip:${hashIpForLog(req)}`;
  const lockoutWait = getActiveLockoutRemainingSec([identifierKey, ipKey]);
  if (lockoutWait > 0) {
    res.status(429).json({
      error: `Too many password recovery attempts. Please wait ${Math.ceil(lockoutWait / 60)} minute${Math.ceil(lockoutWait / 60) === 1 ? '' : 's'} before trying again.`,
    });
    return;
  }

  const account = findAccountByIdentifier(rawIdentifier);
  if (!account) {
    pushSecurityEvent(req, 'password_recovery_attempt', {
      maskedContact: rawIdentifier.includes('@') ? maskContact('email', rawIdentifier) : rawIdentifier.slice(0, 20),
      summary: 'Security-question recovery requested for unmatched identifier',
    });
    saveDB();
    res.status(404).json({
      error: 'No account found matching that username, email, or phone number.',
      code: 'ACCOUNT_NOT_FOUND',
    });
    return;
  }

  if (account.status === 'suspended') {
    res.status(403).json({
      error: 'This account is suspended. Contact a teenConn administrator.',
      code: 'ACCOUNT_SUSPENDED',
    });
    return;
  }

  if (!account.securityQuestion || !account.securityAnswerHash) {
    res.status(400).json({
      error:
        'No security question is saved on this older account yet. Request a one-time admin reset below, then add a security question in Settings.',
      code: 'NO_SECURITY_QUESTION',
    });
    return;
  }

  // Invalidate previous unconsumed recovery sessions for this user
  for (const s of db.recoverySessions || []) {
    if (s.uid === account.uid && !s.consumed) s.consumed = true;
  }

  const now = Date.now();
  const session = {
    id: `rec_${crypto.randomUUID()}`,
    uid: account.uid,
    identifierKey,
    isDecoy: false,
    securityQuestion: account.securityQuestion,
    attempts: 0,
    maxAttempts: RECOVERY_MAX_FAILED_ATTEMPTS,
    verified: false,
    resetTokenHash: undefined as string | undefined,
    expiresAt: now + RECOVERY_TTL_MS,
    consumed: false,
    createdAt: new Date(now).toISOString(),
  };

  db.recoverySessions = db.recoverySessions || [];
  db.recoverySessions.push(session);
  pushSecurityEvent(req, 'password_recovery_attempt', {
    actorUid: account.uid,
    username: account.username,
    summary: `Security-question recovery started for @${account.username}`,
  });
  saveDB();

  res.json({
    ok: true,
    recoveryRequired: true,
    method: 'security_question',
    recoveryId: session.id,
    securityQuestion: account.securityQuestion,
    expiresInSec: Math.floor(RECOVERY_TTL_MS / 1000),
  });
});

// Retired email reset code endpoint — kept as 410 Gone
app.post('/api/auth/verify-reset-code', (_req: Request, res: Response) => {
  res.status(410).json({
    error: 'Email reset codes are disabled. Use your security question to reset your password.',
  });
});

// Step 2 of Self-Service Password Recovery: Verify saved security answer
app.post('/api/auth/verify-security-answer', recoveryLimiter, (req: Request, res: Response) => {
  pruneRecoveryState();
  const recoveryId = String(req.body?.recoveryId || '').trim();
  const rawAnswer = String(req.body?.answer || '').trim();
  const normalizedAnswer = normalizeSecurityAnswerInput(rawAnswer);

  if (!recoveryId || normalizedAnswer.length < 2) {
    res.status(400).json({ error: 'Enter your answer to the security question.' });
    return;
  }

  const session = (db.recoverySessions || []).find((s) => s.id === recoveryId);
  if (!session || session.consumed) {
    res.status(400).json({ error: 'This recovery session has expired or was already used. Please start again.' });
    return;
  }

  const ipKey = `ip:${hashIpForLog(req)}`;
  const lockKeys = [ipKey, session.identifierKey];
  if (session.uid) lockKeys.push(`uid:${session.uid}`);

  const lockoutWait = getActiveLockoutRemainingSec(lockKeys);
  if (lockoutWait > 0) {
    session.consumed = true;
    saveDB();
    res.status(429).json({
      error: `Too many failed attempts. Please wait ${Math.ceil(lockoutWait / 60)} minute${Math.ceil(lockoutWait / 60) === 1 ? '' : 's'} and try again.`,
    });
    return;
  }
  if (session.expiresAt < Date.now()) {
    session.consumed = true;
    saveDB();
    res.status(400).json({ error: 'This recovery session has expired. Please start again.' });
    return;
  }
  if (session.attempts >= session.maxAttempts) {
    session.consumed = true;
    saveDB();
    res.status(429).json({ error: 'Too many incorrect answers. Please start password recovery again.' });
    return;
  }

  const account = session.uid ? db.accounts.find((a) => a.uid === session.uid) : undefined;
  const targetHash = account?.securityAnswerHash || DECOY_ANSWER_HASH;
  const matched =
    Boolean(account && account.status !== 'suspended' && account.securityAnswerHash) &&
    verifySecretValue(normalizedAnswer, targetHash);

  if (!matched) {
    session.attempts += 1;
    const locked = recordFailedRecoveryLockout(lockKeys);
    if (locked) session.consumed = true;
    pushSecurityEvent(req, locked ? 'password_recovery_locked' : 'password_recovery_failed', {
      actorUid: account?.uid,
      username: account?.username,
      summary: locked
        ? `Recovery locked after repeated wrong security answers${account ? ` (@${account.username})` : ''}`
        : `Incorrect security answer entered${account ? ` (@${account.username})` : ''}`,
    });
    saveDB();
    res.status(locked ? 429 : 401).json({
      error: locked
        ? 'Too many incorrect answers. Password recovery is temporarily locked for 15 minutes.'
        : 'That answer did not match. Check spelling and try again.',
      remainingAttempts: Math.max(0, session.maxAttempts - session.attempts),
    });
    return;
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  session.verified = true;
  session.resetTokenHash = hashSecretValue(resetToken);
  session.expiresAt = Date.now() + 10 * 60_000;
  saveDB();

  res.json({
    ok: true,
    recoveryId: session.id,
    resetToken,
    message: 'Security answer verified! Enter your new password twice to finish resetting.',
  });
});

// Step 3 of Self-Service Password Recovery: Set new password & revoke old sessions
app.post('/api/auth/reset-password', recoveryLimiter, (req: Request, res: Response) => {
  pruneRecoveryState();
  const recoveryId = String(req.body?.recoveryId || '').trim();
  const resetToken = String(req.body?.resetToken || '').trim();
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!recoveryId || !resetToken) {
    res.status(400).json({ error: 'Invalid or expired password recovery session.' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'New passwords do not match.' });
    return;
  }

  const session = (db.recoverySessions || []).find((s) => s.id === recoveryId);
  if (!session || session.consumed || !session.verified || !session.resetTokenHash || session.isDecoy || !session.uid) {
    res.status(400).json({ error: 'This recovery session is invalid or already used.' });
    return;
  }
  if (session.expiresAt < Date.now()) {
    session.consumed = true;
    saveDB();
    res.status(400).json({ error: 'This recovery session has expired. Please start again.' });
    return;
  }
  if (!verifySecretValue(resetToken, session.resetTokenHash)) {
    session.consumed = true;
    saveDB();
    res.status(401).json({ error: 'Invalid recovery token. Please restart password recovery.' });
    return;
  }

  const account = db.accounts.find((a) => a.uid === session.uid);
  if (!account || account.status === 'suspended') {
    session.consumed = true;
    saveDB();
    res.status(404).json({ error: 'Account not available.' });
    return;
  }

  // Consume this session and all other open recovery sessions for this user
  for (const s of db.recoverySessions || []) {
    if (s.uid === account.uid) s.consumed = true;
  }
  for (const c of db.otpChallenges || []) {
    if (c.uid === account.uid) c.consumed = true;
  }

  // Update password & revoke old sessions (do not flip emailVerified on security-question reset)
  account.passwordHash = hashPassword(newPassword);
  account.tokenVersion = (account.tokenVersion || 0) + 1;
  account.updatedAt = new Date().toISOString();
  revokeAllUserSessions(account.uid);
  clearRecoveryLockouts([`uid:${account.uid}`, session.identifierKey]);

  pushSecurityEvent(req, 'password_reset_completed', {
    actorUid: account.uid,
    username: account.username,
    summary: `Password reset completed via security question for @${account.username}`,
  });
  saveDB();

  clearSessionCookie(res, req);
  logEvent('info', 'password_reset_completed', { uid: account.uid, username: account.username });
  res.json({
    ok: true,
    message: 'Your password has been reset successfully. You can now log in with your new password.',
  });
});

// Set or update security question for signed-in users (requires current password)
app.post('/api/auth/security-question', requireAuth, authLimiter, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const currentPassword = String(req.body?.currentPassword || '');
  const securityQuestion = String(req.body?.securityQuestion || '').trim();
  const normalizedAnswer = normalizeSecurityAnswerInput(String(req.body?.securityAnswer || ''));

  if (!verifyPassword(currentPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (!SECURITY_QUESTION_SET.has(securityQuestion)) {
    res.status(400).json({ error: 'Please select one of the listed security questions.' });
    return;
  }
  if (normalizedAnswer.length < 2 || normalizedAnswer.length > 120) {
    res.status(400).json({ error: 'Security answer must be between 2 and 120 characters.' });
    return;
  }

  const now = new Date().toISOString();
  user.securityQuestion = securityQuestion;
  user.securityAnswerHash = hashSecretValue(normalizedAnswer);
  user.securityQuestionUpdatedAt = now;
  user.updatedAt = now;
  pushSecurityEvent(req, 'security_question_updated', {
    actorUid: user.uid,
    username: user.username,
    summary: `Security question updated for @${user.username}`,
  });
  saveDB();

  res.json({ ok: true, user: sanitizeAccount(user, true) });
});

app.post('/api/auth/claim-admin', requireAuth, authLimiter, async (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const configuredSecret = (process.env.ADMIN_BOOTSTRAP_SECRET || '').trim();
  if (!configuredSecret) {
    res.status(503).json({
      error: 'Admin bootstrap is disabled. Set ADMIN_BOOTSTRAP_SECRET in your server Environment Variables (e.g. Render → Environment) and redeploy.',
    });
    return;
  }
  const provided = String(req.body?.secret || '').trim();
  if (!provided || !timingSafeStringEqual(provided, configuredSecret)) {
    logEvent('warn', 'admin_claim_rejected', { uid: user.uid });
    res.status(403).json({ error: 'Invalid admin bootstrap secret.' });
    return;
  }
  user.role = 'super_admin';
  user.isVerified = true;
  user.updatedAt = new Date().toISOString();
  markAccountRoleUpdated(user.uid);
  pushAudit(user, 'Claimed super_admin via ADMIN_BOOTSTRAP_SECRET', 'admin_role', user.uid, `@${user.username}`);
  saveDB();
  await flushStorage().catch(() => {});
  logEvent('info', 'admin_role_claimed', { uid: user.uid });
  res.json({ ok: true, user: sanitizeAccount(user, true) });
});

app.post('/api/auth/ws-ticket', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  res.json({ ticket: issueWsTicket(user.uid), expiresInSec: 60 });
});

app.get('/api/auth/me', async (req: Request, res: Response) => {
  const ctx = getSessionContext(req);
  if (!ctx) {
    res.json({ user: null, locked: false, session: null });
    return;
  }
  const { user, session } = ctx;
  await syncAccountRoleFromPg(user);
  const cfg = getSessionConfig();
  const isLocked = Boolean(session?.locked);
  const ttlMs = session
    ? session.rememberMe
      ? cfg.rememberMeDays * 24 * 3600 * 1000
      : session.inactivityLimitMs
    : cfg.rememberMeDays * 24 * 3600 * 1000;
  const token = signToken(user.uid, user.tokenVersion || 0, session?.id, ttlMs);
  if (session && !session.requirePasswordNextTime && !isLocked) {
    setSessionCookie(res, token, req, Math.floor(ttlMs / 1000));
  }
  if (session?.trustedResume && !isLocked) {
    res.json({
      user: null,
      locked: false,
      savedLogin: {
        uid: user.uid,
        displayName: user.displayName,
        username: user.username,
        photoUrl: user.photoUrl || '',
      },
      session: sanitizeSession(session, session.id),
    });
    return;
  }
  if (isLocked) {
    res.json({
      user: {
        uid: user.uid,
        displayName: user.displayName,
        username: user.username,
        photoUrl: user.photoUrl || '',
        role: user.role,
      },
      locked: true,
      session: session ? sanitizeSession(session, session.id) : null,
      token,
    });
    return;
  }
  res.json({
    user: sanitizeAccount(user, true),
    locked: false,
    session: session ? sanitizeSession(session, session.id) : null,
    token,
  });
});

app.get('/api/auth/sessions', requireAuth, (req: Request, res: Response) => {
  pruneSessions();
  const user = (req as any).user as StoredAccount;
  const current = (req as any).session as SessionRecord | null;
  const list = (db.sessions || [])
    .filter((s) => s.uid === user.uid && !s.revokedAt && s.expiresAt > Date.now())
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    .map((s) => sanitizeSession(s, current?.id));
  res.json({
    sessions: list,
    policy: getSessionConfig(),
  });
});

app.delete('/api/auth/sessions/:id', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const current = (req as any).session as SessionRecord | null;
  const target = (db.sessions || []).find((s) => s.id === req.params.id && s.uid === user.uid && !s.revokedAt);
  if (!target) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  target.revokedAt = new Date().toISOString();
  saveDB();
  const signedOutCurrent = Boolean(current && current.id === target.id);
  if (signedOutCurrent) clearSessionCookie(res, req);
  res.json({ ok: true, signedOutCurrent });
});

app.post('/api/auth/sessions/revoke-others', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const current = (req as any).session as SessionRecord | null;
  let revokedCount = 0;
  const nowIso = new Date().toISOString();
  for (const s of db.sessions || []) {
    if (s.uid === user.uid && !s.revokedAt && s.id !== current?.id) {
      s.revokedAt = nowIso;
      revokedCount += 1;
    }
  }
  saveDB();
  res.json({ ok: true, revokedCount });
});

app.post('/api/auth/lock', (req: Request, res: Response) => {
  const ctx = getSessionContext(req);
  if (!ctx) {
    res.status(401).json({ error: 'Not signed in.' });
    return;
  }
  if (!ctx.session) {
    const { session, token, cookieMaxAgeSec } = createUserSession(ctx.user, req, { rememberMe: true });
    session.locked = true;
    saveDB();
    setSessionCookie(res, token, req, cookieMaxAgeSec);
    res.json({ ok: true, locked: true, token, session: sanitizeSession(session, session.id) });
    return;
  }
  ctx.session.locked = true;
  saveDB();
  res.json({ ok: true, locked: true, session: sanitizeSession(ctx.session, ctx.session.id) });
});

app.post('/api/auth/unlock', authLimiter, (req: Request, res: Response) => {
  const ctx = getSessionContext(req);
  if (!ctx) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const password = String(req.body?.password || '');
  if (!password || !verifyPassword(password, ctx.user.passwordHash)) {
    res.status(401).json({ error: 'Incorrect password.' });
    return;
  }
  if (ctx.session) {
    ctx.session.locked = false;
    ctx.session.lastActiveAt = Date.now();
    const cfg = getSessionConfig();
    ctx.session.expiresAt =
      Date.now() + (ctx.session.rememberMe ? cfg.rememberMeDays * 24 * 3600 * 1000 : ctx.session.inactivityLimitMs);
  }
  saveDB();
  const cfg = getSessionConfig();
  const ttlMs = ctx.session
    ? ctx.session.rememberMe
      ? cfg.rememberMeDays * 24 * 3600 * 1000
      : ctx.session.inactivityLimitMs
    : cfg.rememberMeDays * 24 * 3600 * 1000;
  const token = signToken(ctx.user.uid, ctx.user.tokenVersion || 0, ctx.session?.id, ttlMs);
  setSessionCookie(res, token, req, ctx.session?.requirePasswordNextTime ? null : Math.floor(ttlMs / 1000));
  res.json({
    ok: true,
    locked: false,
    token,
    user: sanitizeAccount(ctx.user, true),
    session: ctx.session ? sanitizeSession(ctx.session, ctx.session.id) : null,
  });
});

app.patch('/api/auth/session-preferences', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const current = (req as any).session as SessionRecord | null;
  const cfg = getSessionConfig();
  const b = req.body || {};
  if (current) {
    if (typeof b.requirePasswordNextTime === 'boolean') {
      current.requirePasswordNextTime = b.requirePasswordNextTime;
      if (b.requirePasswordNextTime) {
        current.rememberMe = false;
        current.inactivityLimitMs = cfg.inactivityHours * 3600 * 1000;
        current.expiresAt = Date.now() + current.inactivityLimitMs;
      }
    }
    if (typeof b.rememberMe === 'boolean' && !current.requirePasswordNextTime) {
      current.rememberMe = cfg.allowPersistentLogin && b.rememberMe;
      current.expiresAt =
        Date.now() + (current.rememberMe ? cfg.rememberMeDays * 24 * 3600 * 1000 : current.inactivityLimitMs);
    }
    const ttlMs = current.rememberMe ? cfg.rememberMeDays * 24 * 3600 * 1000 : current.inactivityLimitMs;
    const token = signToken(user.uid, user.tokenVersion || 0, current.id, ttlMs);
    setSessionCookie(res, token, req, current.requirePasswordNextTime ? null : Math.floor(ttlMs / 1000));
    saveDB();
    res.json({ ok: true, session: sanitizeSession(current, current.id), token });
    return;
  }
  res.json({ ok: true, session: null });
});

app.post('/api/auth/personalization/reset', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  user.engagementSignals = {
    likedCategories: {},
    likedAuthorIds: {},
    watchedReelCategories: {},
    savedCategories: {},
    sharedCategories: {},
    hiddenIds: [],
  };
  saveDB();
  res.json({ ok: true });
});

app.patch('/api/auth/profile', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const b = req.body || {};
  const { displayName, username, bio, link, broadLocation, isPrivate, interests, photoUrl, cookieConsent, contactsSynced } = b;

  if (typeof displayName === 'string' && displayName.trim()) user.displayName = displayName.trim().slice(0, 60);
  if (typeof username === 'string') {
    const clean = username.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (clean.length >= 3 && clean !== user.username) {
      if (db.accounts.some((a) => a.username === clean && a.uid !== user.uid)) {
        res.status(409).json({ error: 'Username already taken.' });
        return;
      }
      user.username = clean.slice(0, 30);
    }
  }
  if (typeof bio === 'string') user.bio = bio.trim().slice(0, 300);
  if (typeof link === 'string') {
    const trimmed = link.trim().slice(0, 300);
    if (!trimmed) user.link = '';
    else if (/^https?:\/\//i.test(trimmed)) user.link = trimmed;
    else if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) user.link = `https://${trimmed}`;
  }
  if (typeof b.firstName === 'string' && b.firstName.trim()) user.firstName = b.firstName.trim().slice(0, 40);
  if (typeof b.lastName === 'string' && b.lastName.trim()) user.lastName = b.lastName.trim().slice(0, 40);
  if (typeof b.email === 'string') {
    const nextEmail = normalizeEmailInput(b.email).slice(0, 150);
    if (nextEmail && nextEmail !== (user.email ? normalizeEmailInput(user.email) : '')) {
      if (db.accounts.some((a) => a.email && normalizeEmailInput(a.email) === nextEmail && a.uid !== user.uid)) {
        res.status(409).json({ error: 'This email address is already registered.', field: 'email' });
        return;
      }
      user.email = nextEmail;
    }
  }
  if (typeof b.phone === 'string') {
    const nextPhone = normalizePhoneInput(b.phone).slice(0, 40);
    const digits = nextPhone.replace(/\+/g, '');
    if (digits.length >= 7 && nextPhone !== (user.phone ? normalizePhoneInput(user.phone) : '')) {
      if (
        db.accounts.some((a) => {
          if (a.uid === user.uid || !a.phone) return false;
          const ep = normalizePhoneInput(a.phone);
          return ep === nextPhone || ep.replace(/\+/g, '') === digits;
        })
      ) {
        res.status(409).json({ error: 'This phone number is already associated with another account.', field: 'phone' });
        return;
      }
      user.phone = nextPhone;
    }
  }
  if (typeof b.birthDate === 'string' && b.birthDate.length >= 8) user.birthDate = b.birthDate.slice(0, 20);
  if (typeof broadLocation === 'string') user.broadLocation = broadLocation.trim().slice(0, 60);
  if (typeof isPrivate === 'boolean') user.isPrivate = isPrivate;
  if (Array.isArray(interests)) user.interests = interests.slice(0, 16).map((x) => String(x));
  if (Array.isArray(b.watchPreferences)) user.watchPreferences = b.watchPreferences.slice(0, 16).map((x: any) => String(x));
  if (typeof b.heardFrom === 'string') user.heardFrom = b.heardFrom.slice(0, 80);
  if (typeof b.accountType === 'string') user.accountType = b.accountType.slice(0, 40);
  if (typeof b.onboardingDone === 'boolean') user.onboardingDone = b.onboardingDone;
  if (typeof photoUrl === 'string' && isSafeHttpOrRelativeUrl(photoUrl)) user.photoUrl = photoUrl.slice(0, 600);
  if (typeof contactsSynced === 'boolean') user.contactsSynced = contactsSynced;
  if (Array.isArray(b.blockedIds)) user.blockedIds = b.blockedIds.slice(0, 200).map(String);
  if (Array.isArray(b.restrictedIds)) user.restrictedIds = b.restrictedIds.slice(0, 200).map(String);
  if (Array.isArray(b.hiddenWords)) user.hiddenWords = b.hiddenWords.slice(0, 100).map((w: any) => String(w).trim().toLowerCase()).filter(Boolean);
  if (['everyone', 'following', 'none'].includes(b.allowMentions)) user.allowMentions = b.allowMentions;
  if (typeof b.allowMessageRequests === 'boolean') user.allowMessageRequests = b.allowMessageRequests;
  if (['everyone', 'friends', 'nobody'].includes(b.showActiveStatus)) user.showActiveStatus = b.showActiveStatus;
  if (['everyone', 'friends', 'nobody'].includes(b.showReadReceipts)) user.showReadReceipts = b.showReadReceipts;
  if (['everyone', 'friends', 'nobody'].includes(b.showTypingIndicator)) user.showTypingIndicator = b.showTypingIndicator;
  if (typeof b.storyArchiveEnabled === 'boolean') user.storyArchiveEnabled = b.storyArchiveEnabled;
  if (typeof b.personalizationEnabled === 'boolean') user.personalizationEnabled = b.personalizationEnabled;
  if (b.notificationPrefs && typeof b.notificationPrefs === 'object') {
    user.notificationPrefs = { ...(user.notificationPrefs || {}), ...b.notificationPrefs };
  }
  if (cookieConsent && typeof cookieConsent === 'object') {
    user.cookieConsent = {
      essential: true,
      functional: Boolean(cookieConsent.functional),
      analytics: Boolean(cookieConsent.analytics),
      personalization: Boolean(cookieConsent.personalization),
      updatedAt: new Date().toISOString(),
    };
  }
  user.updatedAt = new Date().toISOString();

  // Propagate updated photoUrl & displayName everywhere across posts, stories, reels, moods, faceoffs, playlists, comments & messages
  if (typeof photoUrl === 'string' || (typeof displayName === 'string' && displayName.trim())) {
    const newPhoto = user.photoUrl || '';
    const newName = user.displayName;
    const newUname = user.username;
    for (const p of db.posts) {
      if (p.authorId === user.uid) {
        p.authorPhotoUrl = newPhoto;
        p.authorName = newName;
        p.authorUsername = newUname;
      }
      if (Array.isArray(p.comments)) {
        for (const c of p.comments) {
          if (c.authorId === user.uid) {
            c.authorPhotoUrl = newPhoto;
            c.authorName = newName;
            c.authorUsername = newUname;
          }
        }
      }
    }
    for (const s of db.stories) {
      if (s.authorId === user.uid) {
        s.authorPhotoUrl = newPhoto;
        s.authorName = newName;
        s.authorUsername = newUname;
      }
      if (Array.isArray(s.viewers)) {
        for (const v of s.viewers) {
          if (v.uid === user.uid) {
            v.photoUrl = newPhoto;
            v.displayName = newName;
            v.username = newUname;
          }
        }
      }
      if (Array.isArray(s.comments)) {
        for (const c of s.comments) {
          if (c.authorId === user.uid) {
            c.authorPhotoUrl = newPhoto;
            c.authorName = newName;
            c.authorUsername = newUname;
          }
        }
      }
    }
    for (const m of db.moods) {
      if (m.authorId === user.uid) {
        m.authorPhotoUrl = newPhoto;
        m.authorName = newName;
        m.authorUsername = newUname;
      }
    }
    for (const fo of db.faceoffs) {
      if (fo.authorId === user.uid) {
        fo.authorPhotoUrl = newPhoto;
        fo.authorName = newName;
        fo.authorUsername = newUname;
      }
    }
    for (const pl of db.moodPlaylists || []) {
      if (pl.authorId === user.uid) {
        pl.authorPhotoUrl = newPhoto;
        pl.authorName = newName;
        pl.authorUsername = newUname;
      }
    }
    for (const cm of db.communities || []) {
      if (Array.isArray(cm.topics)) {
        for (const tp of cm.topics) {
          if (tp.authorId === user.uid) {
            tp.authorPhotoUrl = newPhoto;
            tp.authorName = newName;
            tp.authorUsername = newUname;
          }
        }
      }
    }
    for (const conv of db.conversations || []) {
      if (Array.isArray(conv.messages)) {
        for (const msg of conv.messages) {
          if (msg.senderId === user.uid) {
            msg.senderPhotoUrl = newPhoto;
            msg.senderName = newName;
          }
        }
      }
    }
  }

  saveDB();
  res.json({ user: sanitizeAccount(user, true) });
});

app.post('/api/auth/change-password', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!verifyPassword(currentPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }
  user.passwordHash = hashPassword(newPassword);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.updatedAt = new Date().toISOString();
  revokeAllUserSessions(user.uid);
  const { session, token, cookieMaxAgeSec } = createUserSession(user, req, { rememberMe: true });
  saveDB();
  setSessionCookie(res, token, req, cookieMaxAgeSec);
  res.json({ ok: true, token, session: sanitizeSession(session, session.id) });
});

app.post('/api/auth/birthday-gift', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const year = new Date().getFullYear();
  if (!isTodayBirthday(user.birthDate)) {
    res.status(400).json({ error: 'Birthday gift is only available on your birthday.' });
    return;
  }
  if (user.birthdayGiftClaimedYear === year) {
    res.json({ ok: true, alreadyClaimed: true, user: sanitizeAccount(user, true) });
    return;
  }
  user.birthdayGiftClaimedYear = year;
  user.vibeScore = (user.vibeScore || 0) + 50;
  saveDB();
  res.json({ ok: true, user: sanitizeAccount(user, true) });
});

app.post('/api/auth/deactivate', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  user.deactivated = true;
  user.updatedAt = new Date().toISOString();
  saveDB();
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

app.delete('/api/auth/account', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const password = String(req.body?.password || '');
  if (!password || !verifyPassword(password, user.passwordHash)) {
    res.status(400).json({ error: 'Enter your current password to permanently delete your account.' });
    return;
  }
  db.accounts = db.accounts.filter((a) => a.uid !== user.uid);
  db.posts = db.posts.filter((p) => p.authorId !== user.uid);
  db.stories = db.stories.filter((s) => s.authorId !== user.uid);
  db.moods = db.moods.filter((m) => m.authorId !== user.uid);
  db.faceoffs = db.faceoffs.filter((f) => f.authorId !== user.uid);
  db.follows = db.follows.filter((f) => f.followerId !== user.uid && f.targetId !== user.uid);
  saveDB();
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

// ------------------------------------------------------------
// Safe Local Media Upload (Images + Short Videos)
// ------------------------------------------------------------
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/x-m4a': '.m4a',
  'audio/wav': '.wav',
  'application/pdf': '.pdf',
};

const uploadSchema = z.object({
  mimeType: z.string().min(3).max(80),
  dataBase64: z.string().min(10).max(13_000_000),
});

app.post('/api/upload', requireAuth, uploadLimiter, async (req: Request, res: Response) => {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid upload payload.' });
    return;
  }
  const baseMime = parsed.data.mimeType.toLowerCase().split(';')[0].trim();
  const ext = ALLOWED_MIME_EXT[baseMime];
  if (!ext) {
    res.status(415).json({ error: 'Unsupported file format. Only images, videos, audio, and PDFs are allowed.' });
    return;
  }
  try {
    const cleanBase64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 9 * 1024 * 1024) {
      res.status(413).json({ error: 'File must be smaller than 9 MB.' });
      return;
    }
    if (!verifyFileSignature(baseMime, buffer)) {
      res.status(415).json({ error: 'File content does not match the declared media type.' });
      return;
    }
    const fileName = `${crypto.randomUUID()}${ext}`;
    const stored = await persistMediaFile(fileName, baseMime, buffer, UPLOADS_DIR);
    res.json({
      url: stored.url,
      mimeType: baseMime,
      size: buffer.length,
      storage: stored.backend,
    });
  } catch (err) {
    logEvent('error', 'upload_failed', { reason: (err as Error)?.message });
    res.status(500).json({ error: 'Failed to save media.' });
  }
});

app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    dotfiles: 'deny',
    index: false,
    fallthrough: true,
    setHeaders: (res, filePath) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      if (filePath.toLowerCase().endsWith('.pdf')) {
        res.setHeader('Content-Disposition', 'attachment');
        res.setHeader('Content-Security-Policy', 'sandbox');
      }
    },
  })
);
app.get('/uploads/:fileName', async (req: Request, res: Response) => {
  try {
    const found = await getMediaFileFromPostgres(String(req.params.fileName || ''));
    if (found) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', found.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      if (found.mimeType === 'application/pdf') {
        res.setHeader('Content-Disposition', 'attachment');
        res.setHeader('Content-Security-Policy', 'sandbox');
      }
      res.send(found.data);
      return;
    }
  } catch (err) {
    logEvent('error', 'media_pg_fetch_failed', { reason: (err as Error)?.message });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).json({ error: 'Uploaded file not found.' });
});
app.use('/uploads', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).json({ error: 'Uploaded file not found.' });
});

// ------------------------------------------------------------
// Real Music Search Proxy (iTunes Search API — 30s audio previews!)
// ------------------------------------------------------------
app.get('/api/music/search', async (req: Request, res: Response) => {
  const q = String(req.query.q || '').trim() || 'top hits';
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=15`;
    const r = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!r.ok) throw new Error('Music API unavailable');
    const data: any = await r.json();
    const tracks = (data.results || []).map((t: any) => ({
      trackId: String(t.trackId),
      title: String(t.trackName || 'Untitled'),
      artist: String(t.artistName || 'Unknown Artist'),
      artworkUrl: String(t.artworkUrl100 || '').replace('100x100bb', '200x200bb'),
      previewUrl: String(t.previewUrl || ''),
      durationSec: Math.round((Number(t.trackTimeMillis) || 30000) / 1000),
    }));
    res.json({ tracks });
  } catch (err) {
    console.warn('Music search fallback:', err);
    res.status(502).json({ error: 'Unable to reach music catalog right now. Please try again.' });
  }
});

// Auto-fetch song lyrics from public allowlisted HTTPS lyrics APIs (lrclib.net -> api.lyrics.ovh)
app.get('/api/music/lyrics', requireAuth, async (req: Request, res: Response) => {
  const title = String(req.query.title || '').trim().slice(0, 120);
  const artist = String(req.query.artist || '').trim().slice(0, 120);
  if (!title) return void res.status(400).json({ error: 'Song title required.' });
  const cleanTitle = title.replace(/\s*\((feat|ft|official|lyric|audio|video|remix).*?\)\s*/gi, '').trim() || title;
  const cleanArtist = artist.replace(/\s*\(Uploaded\)\s*/gi, '').trim();

  const extractSnippet = (raw: string): { lines: string[]; snippet: string } => {
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.replace(/^\[[\d:.]+\]\s*/, '').trim())
      .filter((l) => l.length > 2 && !/^paroles de la chanson/i.test(l));
    const sliced = lines.slice(0, 60);
    // Pick a punchy 2-line chorus-like snippet
    const startIdx = lines.length >= 6 ? 2 : 0;
    const snippet = lines.slice(startIdx, startIdx + 2).join('\n').slice(0, 260);
    return { lines: sliced, snippet };
  };

  try {
    const lrcUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}${
      cleanArtist ? `&artist_name=${encodeURIComponent(cleanArtist)}` : ''
    }`;
    const r1 = await fetch(lrcUrl, { signal: AbortSignal.timeout(5000) });
    if (r1.ok) {
      const data: any = await r1.json();
      const raw = String(data?.plainLyrics || data?.syncedLyrics || '').trim();
      if (raw) {
        const parsed = extractSnippet(raw);
        if (parsed.lines.length > 0) {
          res.json({ found: true, source: 'lrclib', ...parsed });
          return;
        }
      }
    }
  } catch {
    // try fallback
  }

  if (cleanArtist) {
    try {
      const ovhUrl = `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`;
      const r2 = await fetch(ovhUrl, { signal: AbortSignal.timeout(5000) });
      if (r2.ok) {
        const data: any = await r2.json();
        const raw = String(data?.lyrics || '').trim();
        if (raw) {
          const parsed = extractSnippet(raw);
          if (parsed.lines.length > 0) {
            res.json({ found: true, source: 'lyrics.ovh', ...parsed });
            return;
          }
        }
      }
    } catch {
      // fall through
    }
  }

  // Try lrclib search if exact get missed
  try {
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim())}`;
    const r3 = await fetch(searchUrl, { signal: AbortSignal.timeout(5000) });
    if (r3.ok) {
      const arr: any = await r3.json();
      const match = Array.isArray(arr) ? arr.find((x: any) => x?.plainLyrics || x?.syncedLyrics) : null;
      if (match) {
        const parsed = extractSnippet(String(match.plainLyrics || match.syncedLyrics));
        if (parsed.lines.length > 0) {
          res.json({ found: true, source: 'lrclib', ...parsed });
          return;
        }
      }
    }
  } catch {
    // ignore
  }

  res.json({ found: false, source: 'none', lines: [], snippet: '' });
});

// ------------------------------------------------------------
// Settings & Public Data
// ------------------------------------------------------------
app.get('/api/settings', (_req: Request, res: Response) => {
  res.json({ settings: db.settings });
});

app.put('/api/settings', requireAdmin, (req: Request, res: Response) => {
  const user = (req as any).user as StoredAccount;
  const b = req.body || {};
  const nextSettings: Record<string, any> = {
    ...db.settings,
    ...(typeof b.appName === 'string' ? { appName: b.appName.slice(0, 40) } : {}),
    ...(typeof b.tagline === 'string' ? { tagline: b.tagline.slice(0, 120) } : {}),
    ...(typeof b.logoUrl === 'string' ? { logoUrl: b.logoUrl.slice(0, 600) } : {}),
    ...(typeof b.iconUrl === 'string' ? { iconUrl: b.iconUrl.slice(0, 600) } : {}),
    ...(typeof b.primaryColor === 'string' ? { primaryColor: b.primaryColor.slice(0, 20) } : {}),
    ...(typeof b.secondaryColor === 'string' ? { secondaryColor: b.secondaryColor.slice(0, 20) } : {}),
    ...(b.radiusPreset ? { radiusPreset: b.radiusPreset } : {}),
    ...(b.fontPreset ? { fontPreset: b.fontPreset } : {}),
    ...(typeof b.maintenanceMode === 'boolean' ? { maintenanceMode: b.maintenanceMode } : {}),
    ...(typeof b.announcementBanner === 'string' ? { announcementBanner: b.announcementBanner.slice(0, 280) } : {}),
    ...(typeof b.cookieNoticeText === 'string' ? { cookieNoticeText: b.cookieNoticeText.slice(0, 400) } : {}),
    ...(typeof b.appVersion === 'string' ? { appVersion: b.appVersion.trim().slice(0, 24) } : {}),
    ...(typeof b.releaseNotes === 'string' ? { releaseNotes: b.releaseNotes.trim().slice(0, 600) } : {}),
    ...(typeof b.publicAppUrl === 'string' && /^https?:\/\//i.test(b.publicAppUrl.trim())
      ? { publicAppUrl: b.publicAppUrl.trim().slice(0, 300) }
      : {}),
    ...(Array.isArray(b.hiddenModules) ? { hiddenModules: b.hiddenModules } : {}),
    ...(b.moduleLabels && typeof b.moduleLabels === 'object' ? { moduleLabels: b.moduleLabels } : {}),
    ...(b.vibeRules && typeof b.vibeRules === 'object' ? { vibeRules: b.vibeRules } : {}),
    ...(b.sessionConfig && typeof b.sessionConfig === 'object'
      ? {
          sessionConfig: {
            ...DEFAULT_SETTINGS.sessionConfig,
            ...(db.settings.sessionConfig || {}),
            inactivityHours: Math.max(1, Math.min(72, Number(b.sessionConfig.inactivityHours) || 5)),
            rememberMeDays: Math.max(1, Math.min(60, Number(b.sessionConfig.rememberMeDays) || 14)),
            allowPersistentLogin: b.sessionConfig.allowPersistentLogin !== false,
          },
        }
      : {}),
    ...(b.storageConfig && typeof b.storageConfig === 'object'
      ? {
          storageConfig: {
            ...DEFAULT_SETTINGS.storageConfig,
            ...(db.settings.storageConfig || {}),
            storyExpiryHours: Math.max(1, Math.min(168, Number(b.storageConfig.storyExpiryHours) || 24)),
            defaultStoryArchiveEnabled: b.storageConfig.defaultStoryArchiveEnabled !== false,
            maxUploadMb: Math.max(1, Math.min(100, Number(b.storageConfig.maxUploadMb) || 25)),
          },
        }
      : {}),
    ...(b.searchConfig && typeof b.searchConfig === 'object'
      ? {
          searchConfig: {
            ...DEFAULT_SETTINGS.searchConfig,
            ...(db.settings.searchConfig || {}),
            enabled: b.searchConfig.enabled !== false,
            includeBioAndInterests: b.searchConfig.includeBioAndInterests !== false,
            includeStories: b.searchConfig.includeStories !== false,
            includeGroups: b.searchConfig.includeGroups !== false,
          },
        }
      : {}),
    ...(b.recommendationConfig && typeof b.recommendationConfig === 'object'
      ? {
          recommendationConfig: {
            ...DEFAULT_SETTINGS.recommendationConfig,
            ...(db.settings.recommendationConfig || {}),
            enabled: b.recommendationConfig.enabled !== false,
            boostInterests: b.recommendationConfig.boostInterests !== false,
            boostFollowing: b.recommendationConfig.boostFollowing !== false,
            boostEngagement: b.recommendationConfig.boostEngagement !== false,
            boostTrending: b.recommendationConfig.boostTrending !== false,
          },
        }
      : {}),
    ...(b.pwaConfig && typeof b.pwaConfig === 'object'
      ? {
          pwaConfig: {
            ...DEFAULT_SETTINGS.pwaConfig,
            ...(db.settings.pwaConfig || {}),
            autoCheckIntervalMinutes: Math.max(1, Math.min(120, Number(b.pwaConfig.autoCheckIntervalMinutes) || 15)),
            autoUpdatePrompt: b.pwaConfig.autoUpdatePrompt !== false,
            allowShare: b.pwaConfig.allowShare !== false,
          },
        }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  db.settings = nextSettings;
  pushAudit(user, 'Updated platform settings', 'platformSettings', 'global', `Version=${db.settings.appVersion}, Color=${db.settings.primaryColor}`);
  saveDB();
  res.json({ settings: db.settings });
});

// ------------------------------------------------------------
// Users, Follow, Mutual Friends & Contact Matching
// ------------------------------------------------------------
function getMutualFriendsInfo(meUid: string, targetUid: string) {
  if (!meUid || !targetUid || meUid === targetUid) {
    return { count: 0, ids: [] as string[], preview: [] as Array<{ uid: string; displayName: string; username: string; photoUrl?: string }> };
  }
  const myFollows = new Set(db.follows.filter((f) => f.followerId === meUid).map((f) => f.targetId));
  const targetFollows = new Set(db.follows.filter((f) => f.followerId === targetUid).map((f) => f.targetId));
  const ids: string[] = [];
  for (const uid of myFollows) {
    if (uid !== meUid && uid !== targetUid && targetFollows.has(uid)) {
      ids.push(uid);
    }
  }
  const preview = ids
    .slice(0, 3)
    .map((id) => db.accounts.find((a) => a.uid === id))
    .filter((a): a is StoredAccount => Boolean(a && a.status === 'active'))
    .map((a) => ({
      uid: a.uid,
      displayName: a.displayName,
      username: a.username,
      photoUrl: a.photoUrl || '',
    }));
  return { count: ids.length, ids, preview };
}

app.get('/api/friends/overview', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));
  const myFollowers = new Set(db.follows.filter((f) => f.targetId === me.uid).map((f) => f.followerId));
  const myInterests = new Set([...(me.interests || []), ...(me.watchPreferences || [])].map((s) => s.toLowerCase()));
  const myLoc = (me.broadLocation || '').trim().toLowerCase();

  const activeOthers = db.accounts.filter((a) => a.uid !== me.uid && a.status === 'active' && !a.deactivated);

  // Follow requests = people following me whom I haven't followed back yet
  const requests = activeOthers
    .filter((a) => myFollowers.has(a.uid) && !myFollows.has(a.uid))
    .map((a) => {
      const m = getMutualFriendsInfo(me.uid, a.uid);
      return {
        ...sanitizeAccount(a),
        isFollowing: false,
        followsYou: true,
        mutualFriendsCount: m.count,
        mutualFriendsPreview: m.preview,
      };
    })
    .sort((a, b) => (b.mutualFriendsCount || 0) - (a.mutualFriendsCount || 0));

  // People You May Know = others I don't follow yet (and not already listed in requests, or prioritized clearly)
  const suggestions = activeOthers
    .filter((a) => !myFollows.has(a.uid) && !myFollowers.has(a.uid))
    .map((a) => {
      const m = getMutualFriendsInfo(me.uid, a.uid);
      const theirInterests = [...(a.interests || []), ...(a.watchPreferences || [])].map((s) => s.toLowerCase());
      const sharedInterests = theirInterests.filter((i) => myInterests.has(i)).length;
      const sameLocation = Boolean(myLoc && a.broadLocation && a.broadLocation.trim().toLowerCase() === myLoc);
      const isOnline = Boolean(a.lastActiveAt && Date.now() - new Date(a.lastActiveAt).getTime() < 3 * 60 * 1000);
      const rank = m.count * 10 + sharedInterests * 3 + (sameLocation ? 4 : 0) + (isOnline ? 1 : 0);
      return {
        ...sanitizeAccount(a),
        isFollowing: false,
        followsYou: false,
        mutualFriendsCount: m.count,
        mutualFriendsPreview: m.preview,
        sharedInterests,
        sameLocation,
        _rank: rank,
        _vibe: a.vibeScore || 0,
      };
    })
    .sort((a, b) => b._rank - a._rank || b._vibe - a._vibe)
    .map(({ _rank, _vibe, ...rest }) => rest);

  // Friends / following
  const following = activeOthers
    .filter((a) => myFollows.has(a.uid))
    .map((a) => {
      const m = getMutualFriendsInfo(me.uid, a.uid);
      return {
        ...sanitizeAccount(a),
        isFollowing: true,
        followsYou: myFollowers.has(a.uid),
        mutualFriendsCount: m.count,
        mutualFriendsPreview: m.preview,
      };
    });

  res.json({ requests, suggestions, following });
});

app.get('/api/users', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const q = String(req.query.q || '').trim().toLowerCase();
  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));
  const myFollowers = new Set(db.follows.filter((f) => f.targetId === me.uid).map((f) => f.followerId));
  const users = db.accounts
    .filter((a) => a.status === 'active')
    .filter((a) => {
      if (!q) return true;
      return a.displayName.toLowerCase().includes(q) || a.username.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (!q) return 0;
      const aStarts = a.displayName.toLowerCase().startsWith(q) || a.username.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.displayName.toLowerCase().startsWith(q) || b.username.toLowerCase().startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.displayName.localeCompare(b.displayName);
    })
    .map((a) => {
      const m = getMutualFriendsInfo(me.uid, a.uid);
      return {
        ...sanitizeAccount(a, false, me.uid),
        isFollowing: myFollows.has(a.uid),
        followsYou: myFollowers.has(a.uid),
        mutualFriendsCount: m.count,
        mutualFriendsPreview: m.preview,
      };
    });
  res.json({ users });
});

app.get('/api/users/:uid', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const target = db.accounts.find((a) => a.uid === req.params.uid);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const isFollowing = db.follows.some((f) => f.followerId === me.uid && f.targetId === target.uid);
  const followsYou = db.follows.some((f) => f.followerId === target.uid && f.targetId === me.uid);
  const m = getMutualFriendsInfo(me.uid, target.uid);
  res.json({
    user: {
      ...sanitizeAccount(target, me.uid === target.uid),
      isFollowing,
      followsYou,
      mutualFriendsCount: m.count,
      mutualFriendsPreview: m.preview,
    },
  });
});

app.get('/api/users/:uid/mutual', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const m = getMutualFriendsInfo(me.uid, req.params.uid);
  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));
  const users = db.accounts
    .filter((a) => m.ids.includes(a.uid) && a.status === 'active')
    .map((a) => ({
      ...sanitizeAccount(a),
      isFollowing: myFollows.has(a.uid),
    }));
  res.json({ users, count: m.count });
});

app.post('/api/users/:uid/dismiss-follower', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const requester = db.accounts.find((a) => a.uid === req.params.uid);
  if (!requester) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const idx = db.follows.findIndex((f) => f.followerId === requester.uid && f.targetId === me.uid);
  if (idx >= 0) {
    db.follows.splice(idx, 1);
    me.followersCount = Math.max(0, me.followersCount - 1);
    requester.followingCount = Math.max(0, requester.followingCount - 1);
    saveDB();
  }
  res.json({ removed: true });
});

app.get('/api/users/:uid/followers', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));
  const followerIds = db.follows.filter((f) => f.targetId === req.params.uid).map((f) => f.followerId);
  const users = db.accounts
    .filter((a) => followerIds.includes(a.uid))
    .map((a) => {
      const m = getMutualFriendsInfo(me.uid, a.uid);
      return { ...sanitizeAccount(a), isFollowing: myFollows.has(a.uid), mutualFriendsCount: m.count };
    });
  res.json({ users });
});

app.get('/api/users/:uid/following', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));
  const targetIds = db.follows.filter((f) => f.followerId === req.params.uid).map((f) => f.targetId);
  const users = db.accounts
    .filter((a) => targetIds.includes(a.uid))
    .map((a) => {
      const m = getMutualFriendsInfo(me.uid, a.uid);
      return { ...sanitizeAccount(a), isFollowing: myFollows.has(a.uid), mutualFriendsCount: m.count };
    });
  res.json({ users });
});

app.post('/api/users/:uid/follow', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const target = db.accounts.find((a) => a.uid === req.params.uid);
  if (!target || target.uid === me.uid) {
    res.status(400).json({ error: 'Invalid follow target.' });
    return;
  }
  const idx = db.follows.findIndex((f) => f.followerId === me.uid && f.targetId === target.uid);
  let following = false;
  if (idx >= 0) {
    db.follows.splice(idx, 1);
    target.followersCount = Math.max(0, target.followersCount - 1);
    me.followingCount = Math.max(0, me.followingCount - 1);
    following = false;
  } else {
    db.follows.push({ followerId: me.uid, targetId: target.uid, createdAt: new Date().toISOString() });
    target.followersCount += 1;
    me.followingCount += 1;
    addVibe(me.uid, 'social', 2);
    pushNotification(target.uid, me, 'follow', `${me.displayName} started following you.`, me.uid);
    following = true;
  }
  saveDB();
  res.json({ following, followersCount: target.followersCount });
});

app.post('/api/contacts/match', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const entries = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
  const normPhones = new Set<string>();
  const normEmails = new Set<string>();
  const invites: Array<{ name: string; contact: string }> = [];

  for (const item of entries.slice(0, 200)) {
    const name = String(item?.name || 'Contact').slice(0, 60);
    const email = item?.email ? String(item.email).trim().toLowerCase() : '';
    const phone = item?.phone ? String(item.phone).replace(/[^\d+]/g, '') : '';
    if (email) normEmails.add(email);
    if (phone.length >= 7) normPhones.add(phone);
    invites.push({ name, contact: email || phone });
  }

  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));
  const matchedAccounts = db.accounts.filter((a) => {
    if (a.uid === me.uid || a.status !== 'active') return false;
    if (a.email && normEmails.has(a.email)) return true;
    if (a.phone && normPhones.has(a.phone)) return true;
    return false;
  });
  const matched = matchedAccounts.map((a) => ({
    ...sanitizeAccount(a),
    isFollowing: myFollows.has(a.uid),
  }));

  me.contactsSynced = true;
  saveDB();

  const unmatched = invites.filter(
    (inv) =>
      !matchedAccounts.some(
        (m) =>
          (m.email && m.email === inv.contact.toLowerCase()) ||
          (m.phone && m.phone === inv.contact.replace(/[^\d+]/g, ''))
      )
  );

  res.json({ matched, unmatched });
});

// ------------------------------------------------------------
// Posts & Reels
// ------------------------------------------------------------
app.get('/api/posts', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const feed = String(req.query.feed || 'all');
  const authorIdFilter = typeof req.query.authorId === 'string' ? req.query.authorId : '';
  const includeReposts = String(req.query.includeReposts || '') === '1';
  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));

  let list = db.posts.filter((p) => p.status === 'active' || p.authorId === me.uid || isAdminUser(me));
  if (authorIdFilter) {
    list = list.filter((p) => p.authorId === authorIdFilter);
  }
  if (feed === 'reposts') {
    list = list.filter((p) => p.kind === 'repost');
  } else if (feed === 'following') {
    list = list.filter((p) => (p.authorId === me.uid || myFollows.has(p.authorId)) && (includeReposts || p.kind !== 'repost'));
  } else if (feed === 'reels') {
    list = list.filter((p) => p.kind === 'reel');
  } else if (feed === 'trending') {
    list = [...list]
      .filter((p) => p.kind !== 'repost')
      .sort(
        (a, b) =>
          (b.likesCount + b.commentsCount * 2 + b.repostsCount * 2) -
          (a.likesCount + a.commentsCount * 2 + a.repostsCount * 2)
      );
  } else if (!includeReposts && !authorIdFilter) {
    list = list.filter((p) => p.kind !== 'repost');
  }
  const enriched = list.map((p) => {
    const authorAcc = db.accounts.find((a) => a.uid === p.authorId);
    const liveComments = Array.isArray(p.comments)
      ? p.comments.map((c: any) => {
          const cAcc = db.accounts.find((a) => a.uid === c.authorId);
          return cAcc
            ? { ...c, authorPhotoUrl: cAcc.photoUrl || '', authorName: cAcc.displayName, authorUsername: cAcc.username }
            : c;
        })
      : p.comments;
    return {
      ...p,
      authorPhotoUrl: authorAcc ? authorAcc.photoUrl || '' : p.authorPhotoUrl,
      authorName: authorAcc ? authorAcc.displayName : p.authorName,
      authorUsername: authorAcc ? authorAcc.username : p.authorUsername,
      authorVibeScore: authorAcc?.vibeScore || 0,
      authorIsVerified: Boolean(authorAcc?.isVerified),
      comments: liveComments,
      liked: (p.likedBy || []).includes(me.uid),
      saved: (p.savedBy || []).includes(me.uid),
      authorIsFollowing: myFollows.has(p.authorId),
    };
  });
  res.json({ posts: enriched });
});

app.post('/api/posts', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const b = req.body || {};
  const now = new Date().toISOString();
  const post = {
    id: `p_${crypto.randomUUID()}`,
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    kind: b.kind === 'reel' || b.kind === 'repost' ? b.kind : 'post',
    content: String(b.content || '').slice(0, 2000),
    mediaUrl: String(b.mediaUrl || '').slice(0, 600),
    mediaType: b.mediaType === 'image' || b.mediaType === 'video' ? b.mediaType : 'none',
    filterPreset: String(b.filterPreset || 'none'),
    imageEdit: b.imageEdit || null,
    textOverlay: b.textOverlay || null,
    music: b.music || null,
    category: String(b.category || 'Lifestyle').slice(0, 40),
    visibility: ['public', 'followers', 'private'].includes(b.visibility) ? b.visibility : 'public',
    status: 'active',
    allowDownload: b.allowDownload !== false,
    originalPostId: b.originalPostId || '',
    originalAuthorUsername: b.originalAuthorUsername || '',
    tags: (String(b.content || '').match(/#([a-z0-9_]{2,30})/gi) || []).map((t) => t.slice(1).toLowerCase()).slice(0, 10),
    likesCount: 0,
    commentsCount: 0,
    repostsCount: 0,
    savesCount: 0,
    likedBy: [] as string[],
    savedBy: [] as string[],
    comments: [] as any[],
    createdAt: now,
    updatedAt: now,
  };
  db.posts.unshift(post);
  me.postsCount += 1;
  addVibe(me.uid, 'creativity', post.kind === 'reel' ? db.settings?.vibeRules?.reel ?? 8 : db.settings?.vibeRules?.post ?? 6);
  saveDB();
  res.status(201).json({ post });
});

app.patch('/api/posts/:id', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  if (post.authorId !== me.uid && !isAdminUser(me)) {
    res.status(403).json({ error: 'Not allowed.' });
    return;
  }
  if (typeof req.body?.content === 'string') post.content = req.body.content.slice(0, 2000);
  if (isAdminUser(me) && ['active', 'hidden', 'removed'].includes(req.body?.status)) {
    post.status = req.body.status;
    pushAudit(me, `Set post status to ${post.status}`, 'post', post.id);
  }
  post.updatedAt = new Date().toISOString();
  saveDB();
  res.json({ post });
});

app.delete('/api/posts/:id', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const idx = db.posts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Not found.' });
    return;
  }
  if (db.posts[idx].authorId !== me.uid && !isAdminUser(me)) {
    res.status(403).json({ error: 'Not allowed.' });
    return;
  }
  if (isAdminUser(me) && db.posts[idx].authorId !== me.uid) {
    pushAudit(me, 'Deleted post', 'post', req.params.id);
  }
  db.posts.splice(idx, 1);
  saveDB();
  res.json({ ok: true });
});

function ensureEngagementSignals(acc: StoredAccount) {
  if (!acc.engagementSignals || typeof acc.engagementSignals !== 'object') {
    acc.engagementSignals = {
      likedCategories: {},
      likedAuthorIds: {},
      watchedReelCategories: {},
      savedCategories: {},
      sharedCategories: {},
      hiddenIds: [],
    };
  }
  return acc.engagementSignals;
}

function recordEngagement(
  acc: StoredAccount,
  kind: 'like' | 'save' | 'comment' | 'repost' | 'watch',
  opts: { category?: string; authorId?: string; weight?: number }
) {
  if (acc.personalizationEnabled === false) return;
  const sig = ensureEngagementSignals(acc);
  const w = Math.max(0.2, Math.min(10, Number(opts.weight ?? 1)));
  const cat = String(opts.category || '').trim().toLowerCase();
  if (cat) {
    const map =
      kind === 'save'
        ? sig.savedCategories
        : kind === 'repost'
        ? sig.sharedCategories
        : kind === 'watch'
        ? sig.watchedReelCategories
        : sig.likedCategories;
    map[cat] = Math.round(((map[cat] || 0) + w) * 10) / 10;
  }
  if (opts.authorId && opts.authorId !== acc.uid && (kind === 'like' || kind === 'comment' || kind === 'repost')) {
    sig.likedAuthorIds[opts.authorId] = Math.round(((sig.likedAuthorIds[opts.authorId] || 0) + w) * 10) / 10;
  }
}

function isBlockedBetween(uidA: string, uidB: string): boolean {
  if (!uidA || !uidB || uidA === uidB) return false;
  const a = db.accounts.find((x) => x.uid === uidA);
  const b = db.accounts.find((x) => x.uid === uidB);
  return Boolean(a?.blockedIds?.includes(uidB) || b?.blockedIds?.includes(uidA));
}

function canViewAuthorContent(viewer: StoredAccount, author: StoredAccount | undefined): boolean {
  if (!author || author.status === 'suspended' || author.deactivated) return false;
  if (viewer.uid === author.uid || isAdminUser(viewer)) return true;
  if (isBlockedBetween(viewer.uid, author.uid)) return false;
  if (author.isPrivate) {
    return db.follows.some((f) => f.followerId === viewer.uid && f.targetId === author.uid);
  }
  return true;
}

app.post('/api/posts/:id/like', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ error: 'Post not found.' });
  post.likedBy = post.likedBy || [];
  const idx = post.likedBy.indexOf(me.uid);
  let liked = false;
  if (idx >= 0) {
    post.likedBy.splice(idx, 1);
    post.likesCount = Math.max(0, post.likesCount - 1);
  } else {
    post.likedBy.push(me.uid);
    post.likesCount += 1;
    liked = true;
    recordEngagement(me, 'like', { category: post.category, authorId: post.authorId, weight: 1.5 });
    pushNotification(post.authorId, me, 'like', `${me.displayName} liked your post.`, post.id);
  }
  saveDB();
  res.json({ liked, likesCount: post.likesCount, likedBy: post.likedBy });
});

app.get('/api/posts/:id/likes', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ error: 'Post not found.' });
  const ids: string[] = Array.isArray(post.likedBy) ? post.likedBy : [];
  const users = ids
    .map((uid) => db.accounts.find((a) => a.uid === uid))
    .filter(Boolean)
    .map((a) => sanitizeAccount(a!, false, me.uid));
  res.json({ users, total: ids.length });
});

app.get('/api/posts/:id', requireAuth, (req: Request, res: Response) => {
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ error: 'Post not found.' });
  const authorAcc = db.accounts.find((a) => a.uid === post.authorId);
  res.json({
    post: {
      ...post,
      authorPhotoUrl: authorAcc ? authorAcc.photoUrl || '' : post.authorPhotoUrl,
      authorName: authorAcc ? authorAcc.displayName : post.authorName,
      authorUsername: authorAcc ? authorAcc.username : post.authorUsername,
      authorVibeScore: authorAcc?.vibeScore || 0,
      authorIsVerified: Boolean(authorAcc?.isVerified),
    },
  });
});

app.post('/api/posts/:id/save', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ error: 'Post not found.' });
  post.savedBy = post.savedBy || [];
  const idx = post.savedBy.indexOf(me.uid);
  let saved = false;
  if (idx >= 0) {
    post.savedBy.splice(idx, 1);
    post.savesCount = Math.max(0, post.savesCount - 1);
  } else {
    post.savedBy.push(me.uid);
    post.savesCount += 1;
    saved = true;
    recordEngagement(me, 'save', { category: post.category, authorId: post.authorId, weight: 2.5 });
  }
  saveDB();
  res.json({ saved, savesCount: post.savesCount });
});

app.post('/api/posts/:id/comment', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ error: 'Post not found.' });
  const content = String(req.body?.content || '').trim().slice(0, 800);
  if (!content) return void res.status(400).json({ error: 'Comment cannot be empty.' });
  const parentId = typeof req.body?.parentId === 'string' ? req.body.parentId.slice(0, 100) : undefined;
  const comment = {
    id: `c_${crypto.randomUUID()}`,
    postId: post.id,
    ...(parentId ? { parentId } : {}),
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    content,
    likesCount: 0,
    likedBy: [] as string[],
    status: 'active',
    createdAt: new Date().toISOString(),
  };
  post.comments = post.comments || [];
  post.comments.push(comment);
  post.commentsCount = post.comments.length;
  recordEngagement(me, 'comment', { category: post.category, authorId: post.authorId, weight: 2 });
  addVibe(me.uid, 'conversations', db.settings?.vibeRules?.comment ?? 2);
  pushNotification(post.authorId, me, 'comment', `${me.displayName} ${parentId ? 'replied to a comment' : 'commented'} on your post.`, post.id);
  saveDB();
  res.status(201).json({ comment, commentsCount: post.commentsCount });
});

app.post('/api/posts/:id/comments/:commentId/like', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ error: 'Post not found.' });
  const comment = (post.comments || []).find((c: any) => c.id === req.params.commentId);
  if (!comment) return void res.status(404).json({ error: 'Comment not found.' });
  comment.likedBy = comment.likedBy || [];
  const idx = comment.likedBy.indexOf(me.uid);
  let liked = false;
  if (idx >= 0) {
    comment.likedBy.splice(idx, 1);
  } else {
    comment.likedBy.push(me.uid);
    liked = true;
  }
  comment.likesCount = comment.likedBy.length;
  saveDB();
  res.json({ liked, likesCount: comment.likesCount, likedBy: comment.likedBy });
});

app.post('/api/posts/:id/repost', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const orig = db.posts.find((p) => p.id === req.params.id);
  if (!orig) return void res.status(404).json({ error: 'Post not found.' });
  const now = new Date().toISOString();
  const repost = {
    ...orig,
    id: `p_${crypto.randomUUID()}`,
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    kind: 'repost',
    originalPostId: orig.originalPostId || orig.id,
    originalAuthorUsername: orig.originalAuthorUsername || orig.authorUsername,
    likesCount: 0,
    commentsCount: 0,
    repostsCount: 0,
    savesCount: 0,
    likedBy: [],
    savedBy: [],
    comments: [],
    createdAt: now,
    updatedAt: now,
  };
  orig.repostsCount = (orig.repostsCount || 0) + 1;
  db.posts.unshift(repost);
  recordEngagement(me, 'repost', { category: orig.category, authorId: orig.authorId, weight: 3 });
  addVibe(me.uid, 'social', 2);
  saveDB();
  res.status(201).json({ post: repost, repostsCount: orig.repostsCount });
});

app.post('/api/reels/:id/watch', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const post = db.posts.find((p) => p.id === req.params.id && p.kind === 'reel');
  if (!post) return void res.status(404).json({ error: 'Reel not found.' });
  const durationSec = Math.max(0, Math.min(300, Number(req.body?.durationSec) || 0));
  if (durationSec >= 3) {
    const weight = Math.min(4, Math.round((durationSec / 10) * 10) / 10);
    recordEngagement(me, 'watch', { category: post.category, authorId: post.authorId, weight });
    saveDB();
  }
  res.json({ ok: true });
});

// ------------------------------------------------------------
// Stories (8s auto-advance + Viewers Tracking + Story Archive!)
// ------------------------------------------------------------
function enrichStoryForViewer(s: Record<string, any>, me: StoredAccount) {
  const authorAcc = db.accounts.find((a) => a.uid === s.authorId);
  return {
    ...s,
    authorPhotoUrl: authorAcc ? authorAcc.photoUrl || '' : s.authorPhotoUrl,
    authorName: authorAcc ? authorAcc.displayName : s.authorName,
    authorUsername: authorAcc ? authorAcc.username : s.authorUsername,
    authorVibeScore: authorAcc?.vibeScore || 0,
    authorIsVerified: Boolean(authorAcc?.isVerified),
    viewers:
      s.authorId === me.uid || isAdminUser(me)
        ? (s.viewers || []).map((v: any) => {
            const vAcc = db.accounts.find((a) => a.uid === v.uid);
            return vAcc ? { ...v, photoUrl: vAcc.photoUrl || '', displayName: vAcc.displayName, username: vAcc.username } : v;
          })
        : [],
    viewersCount: (s.viewers || []).length,
    comments: (s.comments || []).map((c: any) => {
      const cAcc = db.accounts.find((a) => a.uid === c.authorId);
      return cAcc ? { ...c, authorPhotoUrl: cAcc.photoUrl || '', authorName: cAcc.displayName, authorUsername: cAcc.username } : c;
    }),
    hasViewed: (s.viewers || []).some((v: any) => v.uid === me.uid),
    isExpired: new Date(s.expiresAt).getTime() <= Date.now(),
  };
}

function autoArchiveExpiredStories() {
  const now = Date.now();
  let changed = false;
  for (const s of db.stories) {
    if (s.status === 'active' && new Date(s.expiresAt).getTime() <= now) {
      const author = db.accounts.find((a) => a.uid === s.authorId);
      const keepArchive = author
        ? author.storyArchiveEnabled !== false
        : db.settings?.storageConfig?.defaultStoryArchiveEnabled !== false;
      if (keepArchive) {
        s.status = 'archived';
        s.archivedAt = s.archivedAt || new Date(now).toISOString();
        changed = true;
      }
    }
  }
  if (changed) saveDB();
}

app.get('/api/stories', requireAuth, (req: Request, res: Response) => {
  autoArchiveExpiredStories();
  const me = (req as any).user as StoredAccount;
  const includeEnded = req.query.includeEnded === '1';
  const authorFilter = typeof req.query.authorId === 'string' ? req.query.authorId : '';
  const now = Date.now();
  const list = db.stories.filter((s) => {
    if (s.status === 'removed') return false;
    if (authorFilter && s.authorId !== authorFilter) return false;
    const author = db.accounts.find((a) => a.uid === s.authorId);
    if (!canViewAuthorContent(me, author)) return false;
    if (includeEnded) {
      // Only allow owner or admin to view archived/expired stories
      if (s.authorId !== me.uid && !isAdminUser(me)) return false;
      return new Date(s.expiresAt).getTime() <= now || s.status === 'archived';
    }
    return s.status === 'active' && new Date(s.expiresAt).getTime() > now;
  });
  res.json({ stories: list.map((s) => enrichStoryForViewer(s, me)) });
});

app.get('/api/stories/archive', requireAuth, (req: Request, res: Response) => {
  autoArchiveExpiredStories();
  const me = (req as any).user as StoredAccount;
  const list = db.stories
    .filter((s) => s.authorId === me.uid && s.status !== 'removed' && (s.status === 'archived' || new Date(s.expiresAt).getTime() <= Date.now()))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ stories: list.map((s) => enrichStoryForViewer(s, me)) });
});

app.patch('/api/stories/:id/archive', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const story = db.stories.find((s) => s.id === req.params.id);
  if (!story || story.status === 'removed') return void res.status(404).json({ error: 'Story not found.' });
  if (story.authorId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  const wantArchived = typeof req.body?.archived === 'boolean' ? req.body.archived : story.status !== 'archived';
  if (!wantArchived && new Date(story.expiresAt).getTime() <= Date.now()) {
    res.status(400).json({ error: 'This story has already passed its 24-hour window and stays safely in your archive.' });
    return;
  }
  story.status = wantArchived ? 'archived' : 'active';
  if (wantArchived) story.archivedAt = new Date().toISOString();
  saveDB();
  res.json({ story: enrichStoryForViewer(story, me) });
});

const DAILY_DROP_THEMES = [
  'Show us your perfect Friday look.',
  'Share the song stuck in your head right now.',
  'Best view from where you are today.',
  'Something small that made you smile today.',
  'Your desk, study, or creative setup right now.',
  'Drop your favorite throwback photo.',
  'One word + one photo that describes your mood.',
  'Show off your kicks or accessories today.',
  'What are you eating or sipping right now?',
  'Night lights or golden hour — show us your sky!',
];

function getTodayDailyDrop() {
  const now = new Date();
  const dateKey = now.toISOString().slice(0, 10);
  const dayNum = Math.floor(now.getTime() / (24 * 3600 * 1000));
  const theme = DAILY_DROP_THEMES[dayNum % DAILY_DROP_THEMES.length];
  return { dateKey, theme };
}

app.get('/api/daily-drop', requireAuth, (_req: Request, res: Response) => {
  const { dateKey, theme } = getTodayDailyDrop();
  const now = Date.now();
  const responses = db.stories.filter(
    (s) =>
      s.status === 'active' &&
      new Date(s.expiresAt).getTime() > now &&
      (s.dailyDropDate === dateKey || (s.dailyDropTheme && s.dailyDropTheme === theme))
  );
  res.json({ dateKey, theme, responsesCount: responses.length, storyIds: responses.map((s) => s.id) });
});

app.post('/api/stories', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const b = req.body || {};
  const now = new Date();
  const drop = getTodayDailyDrop();
  const isDrop = Boolean(b.isDailyDrop || b.dailyDropTheme);
  const story = {
    id: `st_${crypto.randomUUID()}`,
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    authorVibeScore: me.vibeScore || 0,
    mediaUrl: String(b.mediaUrl || '').slice(0, 600),
    mediaType: b.mediaType === 'image' || b.mediaType === 'video' ? b.mediaType : 'text',
    caption: String(b.caption || '').slice(0, 400),
    gradient: String(b.gradient || 'lime-night'),
    imageEdit: b.imageEdit || null,
    textOverlay: b.textOverlay || null,
    music: b.music || null,
    includeLyrics: Boolean(b.includeLyrics),
    lyricsSnippet: typeof b.lyricsSnippet === 'string' ? b.lyricsSnippet.slice(0, 400) : '',
    lyricsStyle:
      b.lyricsStyle && typeof b.lyricsStyle === 'object'
        ? {
            color: String(b.lyricsStyle.color || '#ffffff').slice(0, 20),
            bg: ['dark', 'lime', 'light', 'none'].includes(b.lyricsStyle.bg) ? b.lyricsStyle.bg : 'dark',
            fontSize: Math.max(10, Math.min(28, Number(b.lyricsStyle.fontSize) || 13)),
            animation: ['none', 'fade', 'bounce', 'slide', 'glow', 'typewriter'].includes(b.lyricsStyle.animation)
              ? b.lyricsStyle.animation
              : 'none',
            yPct: Math.max(12, Math.min(88, Number(b.lyricsStyle.yPct) || 76)),
            fontStyle: b.lyricsStyle.fontStyle === 'normal' ? 'normal' : 'italic',
          }
        : null,
    likedBy: [] as string[],
    mentions: Array.isArray(b.mentions) ? b.mentions.slice(0, 20).map(String) : [],
    dailyDropTheme: isDrop ? String(b.dailyDropTheme || drop.theme).slice(0, 180) : undefined,
    dailyDropDate: isDrop ? drop.dateKey : undefined,
    visibility: b.visibility === 'followers' ? 'followers' : 'public',
    status: 'active',
    reactionsCount: 0,
    viewers: [] as any[],
    comments: [] as any[],
    expiresAt: new Date(
      now.getTime() + Math.max(1, Math.min(168, Number(db.settings?.storageConfig?.storyExpiryHours) || 24)) * 3600 * 1000
    ).toISOString(),
    createdAt: now.toISOString(),
  };
  db.stories.unshift(story);
  if (story.mentions.length > 0) {
    for (const handle of story.mentions) {
      const target = db.accounts.find((a) => a.username === handle.toLowerCase());
      if (target) pushNotification(target.uid, me, 'mention', `${me.displayName} mentioned you in a Daily Drop.`, story.id);
    }
  }
  addVibe(me.uid, 'creativity', 3);
  saveDB();
  res.status(201).json({ story });
});

app.post('/api/stories/:id/view', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const story = db.stories.find((s) => s.id === req.params.id);
  if (!story) return void res.status(404).json({ error: 'Story not found.' });
  story.viewers = story.viewers || [];
  if (story.authorId !== me.uid && !story.viewers.some((v: any) => v.uid === me.uid)) {
    story.viewers.unshift({
      uid: me.uid,
      displayName: me.displayName,
      username: me.username,
      photoUrl: me.photoUrl || '',
      viewedAt: new Date().toISOString(),
    });
    saveDB();
  }
  res.json({
    viewersCount: story.viewers.length,
    viewers: story.authorId === me.uid || isAdminUser(me) ? story.viewers : [],
  });
});

app.post('/api/stories/:id/comment', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const story = db.stories.find((s) => s.id === req.params.id);
  if (!story) return void res.status(404).json({ error: 'Story not found.' });
  const text = String(req.body?.text || '').trim().slice(0, 400);
  if (!text) return void res.status(400).json({ error: 'Comment cannot be empty.' });
  const comment = {
    id: `sc_${crypto.randomUUID()}`,
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    text,
    createdAt: new Date().toISOString(),
  };
  story.comments = story.comments || [];
  story.comments.push(comment);
  pushNotification(story.authorId, me, 'story_comment', `${me.displayName} replied to your story: "${text.slice(0, 50)}"`, story.id);

  // Also deliver the story reply into a direct message conversation with the story owner!
  if (story.authorId !== me.uid) {
    let conv = db.conversations.find(
      (c) => !c.isGroup && (c.memberIds || []).length === 2 && c.memberIds.includes(me.uid) && c.memberIds.includes(story.authorId)
    );
    const nowIso = new Date().toISOString();
    if (!conv) {
      conv = {
        id: `cv_${crypto.randomUUID()}`,
        isGroup: false,
        title: story.authorName || 'Direct Message',
        creatorId: me.uid,
        memberIds: [me.uid, story.authorId],
        adminIds: [me.uid],
        messages: [] as any[],
        savedBy: [] as string[],
        lastMessageText: '',
        lastMessageAt: nowIso,
        createdAt: nowIso,
      };
      db.conversations.unshift(conv);
    }
    const dmMsg = {
      id: `ms_${crypto.randomUUID()}`,
      conversationId: conv.id,
      senderId: me.uid,
      senderName: me.displayName,
      senderPhotoUrl: me.photoUrl || '',
      type: 'story_reply',
      text,
      storyReply: {
        storyId: story.id,
        caption: story.caption || '',
        mediaUrl: story.mediaUrl || '',
        mediaType: story.mediaType,
      },
      readBy: [me.uid],
      savedBy: [] as string[],
      createdAt: nowIso,
    };
    conv.messages = conv.messages || [];
    conv.messages.push(dmMsg);
    conv.lastMessageText = `Replied to story: ${text.slice(0, 80)}`;
    conv.lastMessageAt = nowIso;
  }

  saveDB();
  res.status(201).json({ comment, comments: story.comments });
});

app.post('/api/stories/:id/react', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const story = db.stories.find((s) => s.id === req.params.id);
  if (!story) return void res.status(404).json({ error: 'Story not found.' });
  story.likedBy = Array.isArray(story.likedBy) ? story.likedBy : [];
  const idx = story.likedBy.indexOf(me.uid);
  let liked = false;
  if (idx >= 0) {
    story.likedBy.splice(idx, 1);
    story.reactionsCount = Math.max(0, (story.reactionsCount || 1) - 1);
  } else {
    story.likedBy.push(me.uid);
    story.reactionsCount = Math.max(story.likedBy.length, (story.reactionsCount || 0) + 1);
    liked = true;
    pushNotification(story.authorId, me, 'story_react', `${me.displayName} liked your story.`, story.id);
  }
  saveDB();
  res.json({ liked, reactionsCount: story.reactionsCount, likedBy: story.likedBy });
});

app.get('/api/stories/:id/likes', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const story = db.stories.find((s) => s.id === req.params.id);
  if (!story) return void res.status(404).json({ error: 'Story not found.' });
  const ids: string[] = Array.isArray(story.likedBy) ? story.likedBy : [];
  const users = ids
    .map((uid) => db.accounts.find((a) => a.uid === uid))
    .filter(Boolean)
    .map((a) => sanitizeAccount(a!, false, me.uid));
  res.json({ users, total: Math.max(ids.length, story.reactionsCount || 0) });
});

app.delete('/api/stories/:id', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const idx = db.stories.findIndex((s) => s.id === req.params.id);
  if (idx === -1) return void res.status(404).json({ error: 'Not found.' });
  if (db.stories[idx].authorId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  db.stories.splice(idx, 1);
  saveDB();
  res.json({ ok: true });
});

// ------------------------------------------------------------
// Moods, Face-Offs, Live Sessions, Messages, Communities, Challenges, Events, Memories
// ------------------------------------------------------------
app.get('/api/moods', requireAuth, (_req, res) => {
  const moods = db.moods.map((m) => {
    const acc = db.accounts.find((a) => a.uid === m.authorId);
    return acc
      ? { ...m, authorPhotoUrl: acc.photoUrl || '', authorName: acc.displayName, authorUsername: acc.username }
      : m;
  });
  res.json({ moods });
});
app.post('/api/moods', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const now = new Date();
  const mood = {
    id: `m_${crypto.randomUUID()}`,
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    moodLabel: String(req.body?.moodLabel || 'Just vibing').slice(0, 60),
    caption: String(req.body?.caption || '').slice(0, 280),
    gradient: String(req.body?.gradient || 'lime-night'),
    music: req.body?.music || null,
    visibility: req.body?.visibility || 'public',
    reactionsCount: 0,
    status: 'active',
    expiresAt: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
    createdAt: now.toISOString(),
  };
  db.moods.unshift(mood);
  addVibe(me.uid, 'creativity', db.settings?.vibeRules?.mood ?? 3);
  saveDB();
  res.status(201).json({ mood });
});
app.post('/api/moods/:id/react', requireAuth, (req, res) => {
  const m = db.moods.find((x) => x.id === req.params.id);
  if (!m) return void res.status(404).json({ error: 'Not found.' });
  m.reactionsCount = (m.reactionsCount || 0) + 1;
  saveDB();
  res.json({ reactionsCount: m.reactionsCount });
});
app.patch('/api/moods/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const m = db.moods.find((x) => x.id === req.params.id);
  if (!m || m.authorId !== me.uid) return void res.status(403).json({ error: 'Not allowed.' });
  if (req.body?.status) m.status = req.body.status;
  if (req.body?.visibility) m.visibility = req.body.visibility;
  saveDB();
  res.json({ mood: m });
});
app.delete('/api/moods/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const idx = db.moods.findIndex((x) => x.id === req.params.id);
  if (idx === -1) return void res.status(404).json({ error: 'Not found.' });
  if (db.moods[idx].authorId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  db.moods.splice(idx, 1);
  saveDB();
  res.json({ ok: true });
});

app.get('/api/mood-playlists', requireAuth, (_req, res) => {
  res.json({ playlists: db.moodPlaylists || [] });
});
app.post('/api/mood-playlists', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 80);
  if (!title) return void res.status(400).json({ error: 'Enter a playlist title.' });
  const pl = {
    id: `pl_${crypto.randomUUID()}`,
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    title,
    cadence: b.cadence === 'weekly' ? 'weekly' : 'daily',
    note: String(b.note || '').slice(0, 240),
    tracks: Array.isArray(b.tracks) ? b.tracks.slice(0, 50) : [],
    likesCount: 0,
    createdAt: new Date().toISOString(),
  };
  db.moodPlaylists = db.moodPlaylists || [];
  db.moodPlaylists.unshift(pl);
  saveDB();
  res.status(201).json({ playlist: pl });
});
app.patch('/api/mood-playlists/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const pl = (db.moodPlaylists || []).find((x) => x.id === req.params.id);
  if (!pl) return void res.status(404).json({ error: 'Playlist not found.' });
  if (pl.authorId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  const b = req.body || {};
  if (typeof b.title === 'string' && b.title.trim()) pl.title = b.title.trim().slice(0, 80);
  if (typeof b.note === 'string') pl.note = b.note.slice(0, 240);
  if (b.cadence === 'daily' || b.cadence === 'weekly') pl.cadence = b.cadence;
  if (Array.isArray(b.tracks)) pl.tracks = b.tracks.slice(0, 50);
  saveDB();
  res.json({ playlist: pl });
});
app.post('/api/mood-playlists/:id/like', requireAuth, (req, res) => {
  const pl = (db.moodPlaylists || []).find((x) => x.id === req.params.id);
  if (!pl) return void res.status(404).json({ error: 'Not found.' });
  pl.likesCount = (pl.likesCount || 0) + 1;
  saveDB();
  res.json({ likesCount: pl.likesCount });
});
app.delete('/api/mood-playlists/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const list = db.moodPlaylists || [];
  const idx = list.findIndex((x) => x.id === req.params.id && (x.authorId === me.uid || isAdminUser(me)));
  if (idx === -1) return void res.status(403).json({ error: 'Not allowed.' });
  list.splice(idx, 1);
  saveDB();
  res.json({ ok: true });
});

function enrichFaceOffVoters(fo: Record<string, any>) {
  const votesMap = fo.votes || {};
  const voters = Object.entries(votesMap).map(([uid, optionId]) => {
    const acc = db.accounts.find((a) => a.uid === uid);
    return {
      uid,
      displayName: acc?.displayName || 'Member',
      username: acc?.username || 'member',
      photoUrl: acc?.photoUrl || '',
      optionId: String(optionId),
    };
  });
  const authorAcc = db.accounts.find((a) => a.uid === fo.authorId);
  return {
    ...fo,
    authorPhotoUrl: authorAcc ? authorAcc.photoUrl || '' : fo.authorPhotoUrl,
    authorName: authorAcc ? authorAcc.displayName : fo.authorName,
    authorUsername: authorAcc ? authorAcc.username : fo.authorUsername,
    voters,
  };
}

app.get('/api/faceoffs', requireAuth, (_req, res) => {
  res.json({ faceoffs: db.faceoffs.map(enrichFaceOffVoters) });
});
app.post('/api/faceoffs', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const b = req.body || {};
  const opts = Array.isArray(b.options) ? b.options.slice(0, 6) : [];
  if (opts.length < 2) return void res.status(400).json({ error: 'Provide at least 2 options.' });
  const voteCounts: Record<string, number> = {};
  opts.forEach((o: any) => (voteCounts[o.id] = 0));
  const now = new Date();
  const sanitizeFaceOffMusic = (raw: any) => {
    if (!raw || typeof raw !== 'object') return null;
    const title = String(raw.title || '').trim().slice(0, 120);
    const previewUrl = raw.previewUrl ? String(raw.previewUrl).trim().slice(0, 600) : '';
    if (!title && !previewUrl) return null;
    return {
      trackId: String(raw.trackId || `upload_${crypto.randomUUID()}`).slice(0, 100),
      title: title || 'Custom Audio',
      artist: String(raw.artist || 'Uploaded Track').trim().slice(0, 100),
      artworkUrl: raw.artworkUrl ? String(raw.artworkUrl).trim().slice(0, 600) : undefined,
      previewUrl: previewUrl || undefined,
      durationSec: Number.isFinite(Number(raw.durationSec)) ? Number(raw.durationSec) : undefined,
    };
  };
  const fo = {
    id: `fo_${crypto.randomUUID()}`,
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    kind: b.kind === 'multi' ? 'multi' : 'classic',
    question: String(b.question || '').slice(0, 240),
    category: String(b.category || 'Fashion').slice(0, 40),
    audience: b.audience === 'followers' ? 'followers' : 'public',
    options: opts,
    music: sanitizeFaceOffMusic(b.music),
    voteCounts,
    votes: {} as Record<string, string>,
    totalVotes: 0,
    isDaily: Boolean(b.isDaily),
    status: 'open',
    endsAt: new Date(now.getTime() + (Number(b.durationHours) || 24) * 3600 * 1000).toISOString(),
    createdAt: now.toISOString(),
  };
  db.faceoffs.unshift(fo);
  addVibe(me.uid, 'faceoffs', db.settings?.vibeRules?.faceoff ?? 4);
  saveDB();
  res.status(201).json({ faceoff: enrichFaceOffVoters(fo) });
});
app.patch('/api/faceoffs/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const fo = db.faceoffs.find((x) => x.id === req.params.id);
  if (!fo) return void res.status(404).json({ error: 'Not found.' });
  if (fo.authorId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  if (typeof req.body?.question === 'string' && req.body.question.trim()) {
    fo.question = req.body.question.trim().slice(0, 240);
  }
  if (typeof req.body?.category === 'string') {
    fo.category = req.body.category.slice(0, 40);
  }
  if (req.body?.status === 'open' || req.body?.status === 'closed') {
    fo.status = req.body.status;
  }
  if (Array.isArray(req.body?.options) && req.body.options.length >= 2) {
    fo.options = fo.options.map((oldOpt: any, idx: number) => {
      const incoming = req.body.options[idx];
      const nextMediaUrl =
        incoming && Object.prototype.hasOwnProperty.call(incoming, 'mediaUrl')
          ? typeof incoming.mediaUrl === 'string' && incoming.mediaUrl.trim()
            ? incoming.mediaUrl.trim().slice(0, 600)
            : undefined
          : oldOpt.mediaUrl;
      return {
        ...oldOpt,
        label: incoming?.label ? String(incoming.label).slice(0, 80) : oldOpt.label,
        mediaUrl: nextMediaUrl,
      };
    });
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'music')) {
    const raw = req.body.music;
    if (!raw) {
      fo.music = null;
    } else if (typeof raw === 'object') {
      const title = String(raw.title || '').trim().slice(0, 120);
      const previewUrl = raw.previewUrl ? String(raw.previewUrl).trim().slice(0, 600) : '';
      fo.music =
        title || previewUrl
          ? {
              trackId: String(raw.trackId || `upload_${crypto.randomUUID()}`).slice(0, 100),
              title: title || 'Custom Audio',
              artist: String(raw.artist || 'Uploaded Track').trim().slice(0, 100),
              artworkUrl: raw.artworkUrl ? String(raw.artworkUrl).trim().slice(0, 600) : undefined,
              previewUrl: previewUrl || undefined,
              durationSec: Number.isFinite(Number(raw.durationSec)) ? Number(raw.durationSec) : undefined,
            }
          : null;
    }
  }
  saveDB();
  res.json({ faceoff: enrichFaceOffVoters(fo) });
});
app.post('/api/faceoffs/:id/vote', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const fo = db.faceoffs.find((x) => x.id === req.params.id);
  if (!fo) return void res.status(404).json({ error: 'Not found.' });
  if (fo.status !== 'open') return void res.status(400).json({ error: 'Voting has closed.' });
  fo.votes = fo.votes || {};
  if (fo.votes[me.uid]) return void res.status(409).json({ error: 'You already voted in this Face-Off.' });
  const optId = String(req.body?.optionId || '');
  if (!(optId in fo.voteCounts)) return void res.status(400).json({ error: 'Invalid option.' });
  fo.votes[me.uid] = optId;
  fo.voteCounts[optId] = (fo.voteCounts[optId] || 0) + 1;
  fo.totalVotes = (fo.totalVotes || 0) + 1;
  addVibe(me.uid, 'faceoffs', 2);
  saveDB();
  res.json({ faceoff: enrichFaceOffVoters(fo) });
});
app.delete('/api/faceoffs/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const idx = db.faceoffs.findIndex((x) => x.id === req.params.id);
  if (idx === -1) return void res.status(404).json({ error: 'Not found.' });
  if (db.faceoffs[idx].authorId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  db.faceoffs.splice(idx, 1);
  saveDB();
  res.json({ ok: true });
});

function enrichLiveSession(s: any) {
  const hostAcc = db.accounts.find((a) => a.uid === s.hostId);
  const participantIds = Array.from(new Set([s.hostId, ...(Array.isArray(s.participantIds) ? s.participantIds : [])]));
  const invitedUserIds = Array.isArray(s.invitedUserIds) ? s.invitedUserIds : [];
  const pendingRequestUserIds = Array.isArray(s.pendingRequestUserIds) ? s.pendingRequestUserIds : [];
  const participantProfiles = db.accounts
    .filter((a) => participantIds.includes(a.uid))
    .map((a) => ({
      uid: a.uid,
      displayName: a.displayName,
      username: a.username,
      photoUrl: a.photoUrl || '',
      role: a.uid === s.hostId ? 'host' : 'participant',
    }));
  const pendingRequestProfiles = db.accounts
    .filter((a) => pendingRequestUserIds.includes(a.uid))
    .map((a) => ({
      uid: a.uid,
      displayName: a.displayName,
      username: a.username,
      photoUrl: a.photoUrl || '',
    }));
  return {
    ...s,
    hostPhotoUrl: hostAcc?.photoUrl || s.hostPhotoUrl || '',
    participantIds,
    participantProfiles,
    invitedUserIds,
    pendingRequestUserIds,
    pendingRequestProfiles,
    participantsCount: participantIds.length,
    viewersCount: Number(s.viewersCount) || 0,
  };
}

app.get('/api/live-sessions', requireAuth, (_req, res) => {
  res.json({ sessions: db.liveSessions.filter((s) => s.status !== 'ended').map(enrichLiveSession) });
});

app.get('/api/live-sessions/active-by-user/:uid', requireAuth, (req, res) => {
  const uid = String(req.params.uid || '');
  const found = db.liveSessions.find((s) => s.status === 'live' && s.hostId === uid);
  res.json({ session: found ? enrichLiveSession(found) : null });
});

app.post('/api/live-sessions', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const now = new Date().toISOString();
  const session = {
    id: `lv_${crypto.randomUUID()}`,
    hostId: me.uid,
    hostName: me.displayName,
    hostUsername: me.username,
    hostPhotoUrl: me.photoUrl || '',
    title: String(req.body?.title || 'Live Room').slice(0, 120),
    description: String(req.body?.description || '').slice(0, 400),
    sessionType: req.body?.sessionType || 'video',
    status: 'live',
    participantIds: [me.uid],
    invitedUserIds: [] as string[],
    pendingRequestUserIds: [] as string[],
    participantsCount: 1,
    viewersCount: 0,
    createdAt: now,
  };
  db.liveSessions.unshift(session);
  addVibe(me.uid, 'live', db.settings?.vibeRules?.live ?? 5);

  // Notify followers & mutual friends that this creator went live
  const followers = Array.from(
    new Set(
      db.follows
        .filter((f) => f.targetId === me.uid && f.followerId !== me.uid)
        .map((f) => f.followerId)
    )
  ).slice(0, 100);
  for (const recipientId of followers) {
    db.notifications.unshift({
      id: `nt_${crypto.randomUUID()}`,
      recipientId,
      actorId: me.uid,
      actorName: me.displayName,
      type: 'live_started',
      message: `${me.displayName} is live now: "${session.title}"`,
      targetId: session.id,
      targetType: 'live',
      isRead: false,
      createdAt: now,
    });
    sendToUser(recipientId, { type: 'live:started', session: enrichLiveSession(session) });
  }
  saveDB();
  res.status(201).json({ session: enrichLiveSession(session) });
});

app.patch('/api/live-sessions/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const s = db.liveSessions.find((x) => x.id === req.params.id);
  if (!s) return void res.status(404).json({ error: 'Not found.' });
  if (s.hostId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  if (['live', 'scheduled', 'ended'].includes(req.body?.status)) s.status = req.body.status;
  if (typeof req.body?.title === 'string' && req.body.title.trim()) s.title = req.body.title.trim().slice(0, 120);
  saveDB();
  const enriched = enrichLiveSession(s);
  if (s.status === 'ended') {
    for (const [sock, meta] of clients.entries()) {
      if (meta.room === s.id && sock.readyState === WebSocket.OPEN) {
        sock.send(JSON.stringify({ type: 'live:ended', room: s.id }));
      }
    }
  }
  res.json({ session: enriched });
});

app.post('/api/live-sessions/:id/invite', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const s = db.liveSessions.find((x) => x.id === req.params.id);
  if (!s || s.status === 'ended') return void res.status(404).json({ error: 'Live session not found.' });
  if (s.hostId !== me.uid && !isAdminUser(me)) {
    return void res.status(403).json({ error: 'Only the host can invite participants on stage.' });
  }
  const targetUserId = String(req.body?.userId || '').trim();
  const target = db.accounts.find((a) => a.uid === targetUserId && a.status !== 'suspended');
  if (!target || target.uid === s.hostId) return void res.status(404).json({ error: 'User not found.' });
  if ((target.blockedIds || []).includes(me.uid) || (me.blockedIds || []).includes(target.uid)) {
    return void res.status(403).json({ error: 'Cannot invite this user.' });
  }
  s.invitedUserIds = Array.from(new Set([...(s.invitedUserIds || []), target.uid]));
  s.pendingRequestUserIds = (s.pendingRequestUserIds || []).filter((id: string) => id !== target.uid);
  const now = new Date().toISOString();
  db.notifications.unshift({
    id: `nt_${crypto.randomUUID()}`,
    recipientId: target.uid,
    actorId: me.uid,
    actorName: me.displayName,
    type: 'live_invite',
    message: `${me.displayName} invited you to join their live: "${s.title}"`,
    targetId: s.id,
    targetType: 'live',
    isRead: false,
    createdAt: now,
  });
  saveDB();
  const enriched = enrichLiveSession(s);
  sendToUser(target.uid, { type: 'live:invite', session: enriched, fromName: me.displayName });
  res.json({ session: enriched });
});

app.post('/api/live-sessions/:id/request-join', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const s = db.liveSessions.find((x) => x.id === req.params.id);
  if (!s || s.status !== 'live') return void res.status(404).json({ error: 'Live session not active.' });
  if (s.hostId === me.uid || (s.participantIds || []).includes(me.uid)) {
    res.json({ session: enrichLiveSession(s), role: s.hostId === me.uid ? 'host' : 'participant' });
    return;
  }
  s.pendingRequestUserIds = Array.from(new Set([...(s.pendingRequestUserIds || []), me.uid]));
  saveDB();
  const enriched = enrichLiveSession(s);
  sendToUser(s.hostId, {
    type: 'live:state',
    room: s.id,
    action: 'request_join',
    userId: me.uid,
    userName: me.displayName,
    session: enriched,
  });
  res.json({ session: enriched, status: 'requested' });
});

app.post('/api/live-sessions/:id/invite-respond', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const s = db.liveSessions.find((x) => x.id === req.params.id);
  if (!s || s.status !== 'live') return void res.status(404).json({ error: 'Live session not active.' });
  const accept = Boolean(req.body?.accept);
  const wasInvited = (s.invitedUserIds || []).includes(me.uid);
  if (!wasInvited) return void res.status(403).json({ error: 'You do not have an active invitation for this live.' });
  s.invitedUserIds = (s.invitedUserIds || []).filter((id: string) => id !== me.uid);
  s.pendingRequestUserIds = (s.pendingRequestUserIds || []).filter((id: string) => id !== me.uid);
  if (accept) {
    s.participantIds = Array.from(new Set([s.hostId, ...(s.participantIds || []), me.uid]));
    s.participantsCount = s.participantIds.length;
  }
  saveDB();
  const enriched = enrichLiveSession(s);
  for (const [sock, meta] of clients.entries()) {
    if (meta.room === s.id && sock.readyState === WebSocket.OPEN) {
      sock.send(
        JSON.stringify({
          type: 'live:state',
          room: s.id,
          action: accept ? 'participant_joined' : 'invite_declined',
          userId: me.uid,
          userName: me.displayName,
          session: enriched,
        })
      );
    }
  }
  res.json({ session: enriched, role: accept ? 'participant' : 'viewer' });
});

app.post('/api/live-sessions/:id/manage-participant', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const s = db.liveSessions.find((x) => x.id === req.params.id);
  if (!s || s.status === 'ended') return void res.status(404).json({ error: 'Live session not found.' });
  const targetUserId = String(req.body?.userId || me.uid).trim();
  const action = String(req.body?.action || '').trim();
  const isHost = s.hostId === me.uid || isAdminUser(me);
  if (action === 'leave' && targetUserId === me.uid && me.uid !== s.hostId) {
    s.participantIds = (s.participantIds || []).filter((id: string) => id !== me.uid);
    s.participantsCount = Math.max(1, s.participantIds.length);
  } else if (isHost && action === 'approve') {
    s.pendingRequestUserIds = (s.pendingRequestUserIds || []).filter((id: string) => id !== targetUserId);
    s.invitedUserIds = (s.invitedUserIds || []).filter((id: string) => id !== targetUserId);
    s.participantIds = Array.from(new Set([s.hostId, ...(s.participantIds || []), targetUserId]));
    s.participantsCount = s.participantIds.length;
  } else if (isHost && (action === 'decline' || action === 'remove')) {
    s.pendingRequestUserIds = (s.pendingRequestUserIds || []).filter((id: string) => id !== targetUserId);
    s.invitedUserIds = (s.invitedUserIds || []).filter((id: string) => id !== targetUserId);
    if (targetUserId !== s.hostId) {
      s.participantIds = (s.participantIds || []).filter((id: string) => id !== targetUserId);
      s.participantsCount = Math.max(1, s.participantIds.length);
    }
  } else {
    return void res.status(403).json({ error: 'Not allowed.' });
  }
  saveDB();
  const enriched = enrichLiveSession(s);
  for (const [sock, meta] of clients.entries()) {
    if (meta.room === s.id && sock.readyState === WebSocket.OPEN) {
      sock.send(
        JSON.stringify({
          type: 'live:state',
          room: s.id,
          action,
          userId: targetUserId,
          session: enriched,
        })
      );
    }
  }
  res.json({ session: enriched });
});

function enrichConversation(conv: any, meUid: string) {
  const peerIds = (conv.memberIds || []).filter((id: string) => id !== meUid);
  const peerAcc = !conv.isGroup && peerIds.length > 0 ? db.accounts.find((a) => a.uid === peerIds[0]) : null;
  const unreadCount = (conv.messages || []).filter(
    (m: any) => m.senderId !== meUid && !(m.readBy || []).includes(meUid)
  ).length;
  const messages = (conv.messages || []).map((m: any) => {
    const readBy: string[] = Array.isArray(m.readBy) ? m.readBy : [m.senderId];
    // Filter visible read receipts based on each reader's privacy preference
    const seenBy = readBy.filter((readerId) => {
      if (readerId === m.senderId) return false;
      const reader = db.accounts.find((a) => a.uid === readerId);
      if (!reader) return false;
      return canViewerSeePrivacy(reader, meUid, 'showReadReceipts');
    });
    return { ...m, readBy, seenBy };
  });
  return {
    ...conv,
    messages,
    displayTitle: conv.isGroup ? conv.title : peerAcc ? peerAcc.displayName : conv.title,
    peer: peerAcc ? sanitizeAccount(peerAcc, false, meUid) : null,
    memberProfiles: db.accounts
      .filter((a) => (conv.memberIds || []).includes(a.uid))
      .map((a) => sanitizeAccount(a, false, meUid)),
    savedBy: conv.savedBy || [],
    unreadCount,
  };
}

app.get('/api/conversations/unread-count', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const count = db.conversations
    .filter((c) => (c.memberIds || []).includes(me.uid))
    .reduce(
      (sum, c) =>
        sum +
        (c.messages || []).filter((m: any) => m.senderId !== me.uid && !(m.readBy || []).includes(me.uid)).length,
      0
    );
  res.json({ unreadCount: count });
});

app.get('/api/conversations', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  // Deduplicate any duplicate 1:1 conversations between the same pair of users
  const seenDmPairs = new Map<string, any>();
  let merged = false;
  const kept: any[] = [];
  for (const c of db.conversations) {
    if (!c.isGroup && (c.memberIds || []).length === 2) {
      const key = [...c.memberIds].sort().join('::');
      const existing = seenDmPairs.get(key);
      if (existing) {
        const msgMap = new Map<string, any>();
        [...(existing.messages || []), ...(c.messages || [])].forEach((m: any) => msgMap.set(m.id, m));
        existing.messages = Array.from(msgMap.values()).sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        const last = existing.messages[existing.messages.length - 1];
        if (last) {
          existing.lastMessageAt = last.createdAt;
          existing.lastMessageText = last.text || `[${last.type || 'attachment'}]`;
        }
        merged = true;
        continue;
      }
      seenDmPairs.set(key, c);
    }
    kept.push(c);
  }
  if (merged) {
    db.conversations = kept;
    saveDB();
  }

  const list = db.conversations
    .filter((c) => (c.memberIds || []).includes(me.uid))
    .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
    .map((c) => enrichConversation(c, me.uid));
  res.json({ conversations: list });
});

function broadcastGroupUpdate(conv: any, actorUid: string, event = 'updated') {
  for (const uid of conv.memberIds || []) {
    sendToUser(uid, {
      type: 'group:updated',
      conversationId: conv.id,
      event,
      actorUid,
      conversation: enrichConversation(conv, uid),
    });
  }
}

app.patch('/api/conversations/:id/theme', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  const { bgTheme, bgImageUrl, scope = 'me' } = req.body || {};
  const nextTheme = {
    theme: typeof bgTheme === 'string' ? bgTheme.slice(0, 60) : 'default',
    imageUrl: typeof bgImageUrl === 'string' ? bgImageUrl.slice(0, 600) : '',
  };
  conv.bgThemes = conv.bgThemes || {};
  if (scope === 'everyone' && conv.isGroup) {
    conv.sharedBgTheme = nextTheme;
    for (const memberId of conv.memberIds || []) {
      conv.bgThemes[memberId] = { ...nextTheme };
    }
    saveDB();
    broadcastGroupUpdate(conv, me.uid, 'theme_changed');
    res.json({ ok: true, chatTheme: nextTheme, scope: 'everyone', conversation: enrichConversation(conv, me.uid) });
    return;
  }
  conv.bgThemes[me.uid] = nextTheme;
  saveDB();
  res.json({ ok: true, chatTheme: nextTheme, scope: 'me', conversation: enrichConversation(conv, me.uid) });
});

app.patch('/api/conversations/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  if (!conv.isGroup) return void res.status(400).json({ error: 'Only group chats can be edited.' });
  const { title, avatarUrl } = req.body || {};
  let changed = false;
  if (typeof title === 'string' && title.trim()) {
    conv.title = title.trim().slice(0, 80);
    changed = true;
  }
  if (typeof avatarUrl === 'string') {
    if (avatarUrl && !isSafeHttpOrRelativeUrl(avatarUrl)) {
      return void res.status(400).json({ error: 'Invalid group photo URL.' });
    }
    conv.avatarUrl = avatarUrl.slice(0, 600);
    changed = true;
  }
  if (changed) {
    saveDB();
    broadcastGroupUpdate(conv, me.uid, 'edited');
  }
  res.json({ ok: true, conversation: enrichConversation(conv, me.uid) });
});

app.post('/api/conversations/:id/members', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  if (!conv.isGroup) return void res.status(400).json({ error: 'Cannot add members to a direct message.' });
  const requestedIds: string[] = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
  const added: string[] = [];
  for (const rawId of requestedIds) {
    const id = String(rawId || '').trim();
    if (!id || (conv.memberIds || []).includes(id)) continue;
    const target = db.accounts.find((a) => a.uid === id && a.status !== 'suspended');
    if (!target) continue;
    if ((target.blockedIds || []).includes(me.uid) || (me.blockedIds || []).includes(target.uid)) continue;
    conv.memberIds.push(target.uid);
    added.push(target.uid);
    db.notifications.unshift({
      id: `nt_${crypto.randomUUID()}`,
      recipientId: target.uid,
      actorId: me.uid,
      actorName: me.displayName,
      type: 'group_added',
      message: `${me.displayName} added you to group "${conv.title}"`,
      targetId: conv.id,
      targetType: 'conversation',
      isRead: false,
      createdAt: new Date().toISOString(),
    });
  }
  if (added.length > 0) {
    saveDB();
    broadcastGroupUpdate(conv, me.uid, 'members_added');
  }
  res.json({ ok: true, addedCount: added.length, conversation: enrichConversation(conv, me.uid) });
});

app.post('/api/conversations/:id/leave', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  if (!conv.isGroup) return void res.status(400).json({ error: 'Use delete to remove a direct message.' });
  conv.memberIds = (conv.memberIds || []).filter((id: string) => id !== me.uid);
  conv.adminIds = (conv.adminIds || []).filter((id: string) => id !== me.uid);
  if (conv.creatorId === me.uid && conv.memberIds.length > 0) {
    conv.creatorId = conv.adminIds[0] || conv.memberIds[0];
    if (!conv.adminIds.includes(conv.creatorId)) conv.adminIds.push(conv.creatorId);
  }
  if (conv.memberIds.length === 0) {
    db.conversations = db.conversations.filter((c) => c.id !== conv.id);
  }
  saveDB();
  broadcastGroupUpdate(conv, me.uid, 'member_left');
  res.json({ ok: true, left: true });
});

app.delete('/api/conversations/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  const canDeleteForAll =
    !conv.isGroup ||
    conv.creatorId === me.uid ||
    (conv.adminIds || []).includes(me.uid) ||
    isAdminUser(me);
  if (!canDeleteForAll) {
    return void res.status(403).json({
      error: 'Only the group creator or a group admin can delete this group for everyone. You can leave the group instead.',
    });
  }
  const notifyMembers = [...(conv.memberIds || [])];
  db.conversations = db.conversations.filter((c) => c.id !== conv.id);
  saveDB();
  for (const uid of notifyMembers) {
    sendToUser(uid, { type: 'group:updated', conversationId: conv.id, event: 'deleted', actorUid: me.uid });
  }
  res.json({ ok: true, deletedForEveryone: true });
});

app.post('/api/conversations', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const rawMembers = ((req.body?.memberIds as string[]) || []).filter((id) => id && id !== me.uid);
  const members = Array.from(new Set([me.uid, ...rawMembers]));
  if (members.length < 2) {
    res.status(400).json({ error: 'Select at least one other member.' });
    return;
  }
  const isGroup = Boolean(req.body?.isGroup || members.length > 2);

  // Deduplicate existing 1:1 DM
  if (!isGroup && members.length === 2) {
    const existing = db.conversations.find(
      (c) => !c.isGroup && (c.memberIds || []).length === 2 && members.every((m) => c.memberIds.includes(m))
    );
    if (existing) {
      res.json({ conversation: enrichConversation(existing, me.uid) });
      return;
    }
  }

  const now = new Date().toISOString();
  const peerAcc = !isGroup ? db.accounts.find((a) => a.uid === members.find((m) => m !== me.uid)) : null;
  const conv = {
    id: `cv_${crypto.randomUUID()}`,
    isGroup,
    title: String(req.body?.title || peerAcc?.displayName || 'Group Chat').slice(0, 80),
    creatorId: me.uid,
    memberIds: members,
    adminIds: [me.uid],
    messages: [] as any[],
    savedBy: [] as string[],
    lastMessageText: '',
    lastMessageAt: now,
    createdAt: now,
  };
  db.conversations.unshift(conv);
  saveDB();
  res.status(201).json({ conversation: enrichConversation(conv, me.uid) });
});

app.post('/api/conversations/:id/read', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  let changed = false;
  (conv.messages || []).forEach((m: any) => {
    m.readBy = m.readBy || [m.senderId];
    if (!m.readBy.includes(me.uid)) {
      m.readBy.push(me.uid);
      changed = true;
    }
  });
  if (changed) {
    saveDB();
    (conv.memberIds || [])
      .filter((id: string) => id !== me.uid)
      .forEach((uid: string) => {
        if (canViewerSeePrivacy(me, uid, 'showReadReceipts')) {
          sendToUser(uid, {
            type: 'chat:read',
            conversationId: conv.id,
            readerId: me.uid,
          });
        }
      });
  }
  res.json({ ok: true, unreadCount: 0 });
});

app.post('/api/conversations/:id/save', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  conv.savedBy = conv.savedBy || [];
  const idx = conv.savedBy.indexOf(me.uid);
  let saved = false;
  if (idx >= 0) conv.savedBy.splice(idx, 1);
  else {
    conv.savedBy.push(me.uid);
    saved = true;
  }
  saveDB();
  res.json({ saved, savedBy: conv.savedBy });
});

app.post('/api/conversations/:id/messages', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  const b = req.body || {};
  const msgType = String(b.type || 'text');
  const text = String(b.text || '').trim().slice(0, 2000);
  const mediaUrl = typeof b.mediaUrl === 'string' ? b.mediaUrl.slice(0, 600) : undefined;
  if (!text && !mediaUrl && !b.poll && !b.meta && !b.sticker && !b.storyReply && !b.postShare) {
    return void res.status(400).json({ error: 'Empty message.' });
  }
  const viewLimit = b.viewLimit === 1 || b.viewLimit === 2 ? b.viewLimit : undefined;
  const msg: any = {
    id: `ms_${crypto.randomUUID()}`,
    conversationId: conv.id,
    senderId: me.uid,
    senderName: me.displayName,
    senderPhotoUrl: me.photoUrl || '',
    type: msgType,
    text,
    mediaUrl,
    fileName: typeof b.fileName === 'string' ? b.fileName.slice(0, 140) : undefined,
    viewLimit,
    viewsBy: {} as Record<string, number>,
    poll: b.poll || undefined,
    meta: b.meta || undefined,
    replyTo:
      b.replyTo && typeof b.replyTo === 'object' && typeof b.replyTo.id === 'string'
        ? {
            id: String(b.replyTo.id).slice(0, 120),
            senderName: String(b.replyTo.senderName || 'Member').slice(0, 80),
            text: String(b.replyTo.text || '').slice(0, 220),
            type: typeof b.replyTo.type === 'string' ? b.replyTo.type.slice(0, 30) : 'text',
          }
        : undefined,
    forwardedFrom: typeof b.forwardedFrom === 'string' ? b.forwardedFrom.slice(0, 80) : undefined,
    storyReply: b.storyReply || undefined,
    postShare: b.postShare || undefined,
    readBy: [me.uid],
    savedBy: [] as string[],
    createdAt: new Date().toISOString(),
  };
  conv.messages = conv.messages || [];
  conv.messages.push(msg);
  const preview =
    text ||
    (msgType === 'voice' || msgType === 'audio'
      ? '🎤 Voice note'
      : msgType === 'image'
      ? viewLimit
        ? `📷 View ${viewLimit === 1 ? 'once' : 'twice'} photo`
        : '📷 Photo'
      : msgType === 'video'
      ? '🎬 Video'
      : msgType === 'poll'
      ? `📊 Poll: ${b.poll?.question || ''}`
      : msgType === 'sticker'
      ? '✨ Sticker'
      : msgType === 'post_share'
      ? '↪ Shared a post'
      : `📎 ${msgType}`);
  conv.lastMessageText = preview.slice(0, 140);
  conv.lastMessageAt = msg.createdAt;
  // Direct messages stay inside Messages inbox (do NOT send to Notifications tab)
  saveDB();
  const outboundMsg = { ...msg, seenBy: [] as string[] };
  (conv.memberIds || [])
    .filter((id: string) => id !== me.uid)
    .forEach((uid: string) => {
      sendToUser(uid, {
        type: 'chat:message',
        conversationId: conv.id,
        message: outboundMsg,
      });
    });
  res.status(201).json({ message: outboundMsg });
});

// Log voice / video call start / end / missed events directly into the 1:1 chat thread
app.post('/api/conversations/by-peer/:peerUid/call-log', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const peerUid = String(req.params.peerUid || '').trim();
  const peerAcc = db.accounts.find((a) => a.uid === peerUid);
  if (!peerAcc || peerUid === me.uid) return void res.status(404).json({ error: 'Peer not found.' });

  const mode = req.body?.mode === 'video' ? 'video' : 'voice';
  const event = ['started', 'ended', 'missed', 'declined'].includes(req.body?.event)
    ? req.body.event
    : 'started';
  const durationSec = Math.max(0, Math.min(86400, Number(req.body?.durationSec) || 0));
  const fmtDur = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  let conv = db.conversations.find(
    (c) => !c.isGroup && (c.memberIds || []).length === 2 && c.memberIds.includes(me.uid) && c.memberIds.includes(peerUid)
  );
  const nowIso = new Date().toISOString();
  if (!conv) {
    conv = {
      id: `cv_${crypto.randomUUID()}`,
      isGroup: false,
      title: peerAcc.displayName,
      creatorId: me.uid,
      memberIds: [me.uid, peerUid],
      adminIds: [me.uid],
      messages: [] as any[],
      savedBy: [] as string[],
      lastMessageText: '',
      lastMessageAt: nowIso,
      createdAt: nowIso,
    };
    db.conversations.unshift(conv);
  }

  const labelMode = mode === 'video' ? 'Video call' : 'Voice call';
  const text =
    event === 'started'
      ? `${labelMode} started`
      : event === 'ended'
      ? `${labelMode} ended${durationSec > 0 ? ` · ${fmtDur(durationSec)}` : ''}`
      : event === 'declined'
      ? `${labelMode} declined`
      : `Missed ${mode} call`;

  const msg: any = {
    id: `ms_${crypto.randomUUID()}`,
    conversationId: conv.id,
    senderId: me.uid,
    senderName: me.displayName,
    senderPhotoUrl: me.photoUrl || '',
    type: 'call',
    text,
    meta: { callMode: mode, callEvent: event, durationSec },
    readBy: [me.uid],
    savedBy: [] as string[],
    createdAt: nowIso,
  };
  conv.messages = conv.messages || [];
  conv.messages.push(msg);
  conv.lastMessageText = `${mode === 'video' ? '📹' : '📞'} ${text}`;
  conv.lastMessageAt = nowIso;
  saveDB();

  const outboundMsg = { ...msg, seenBy: [] as string[] };
  [me.uid, peerUid].forEach((uid) => {
    sendToUser(uid, {
      type: 'chat:message',
      conversationId: conv!.id,
      message: outboundMsg,
    });
  });
  res.status(201).json({ conversationId: conv.id, message: outboundMsg });
});

app.post('/api/conversations/:id/messages/:msgId/view', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not allowed.' });
  const msg = (conv.messages || []).find((m: any) => m.id === req.params.msgId);
  if (!msg) return void res.status(404).json({ error: 'Message not found.' });
  msg.viewsBy = msg.viewsBy || {};
  if (msg.senderId !== me.uid && msg.viewLimit) {
    const used = Number(msg.viewsBy[me.uid] || 0);
    if (used >= msg.viewLimit) {
      return void res.status(403).json({ error: 'View limit reached for this media.' });
    }
    msg.viewsBy[me.uid] = used + 1;
    saveDB();
  }
  res.json({ message: msg });
});

app.post('/api/conversations/:id/messages/:msgId/save', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not allowed.' });
  const msg = (conv.messages || []).find((m: any) => m.id === req.params.msgId);
  if (!msg) return void res.status(404).json({ error: 'Message not found.' });
  msg.savedBy = msg.savedBy || [];
  const idx = msg.savedBy.indexOf(me.uid);
  if (idx >= 0) msg.savedBy.splice(idx, 1);
  else msg.savedBy.push(me.uid);
  saveDB();
  res.json({ message: msg });
});

app.post('/api/conversations/:id/messages/:msgId/poll-vote', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not allowed.' });
  const msg = (conv.messages || []).find((m: any) => m.id === req.params.msgId);
  if (!msg || !msg.poll) return void res.status(404).json({ error: 'Poll not found.' });
  const optIdx = Number(req.body?.optionIndex);
  if (Number.isNaN(optIdx) || !msg.poll.options?.[optIdx]) return void res.status(400).json({ error: 'Invalid option.' });
  msg.poll.votes = msg.poll.votes || {};
  msg.poll.votes[me.uid] = optIdx;
  saveDB();
  res.json({ message: msg });
});

app.patch('/api/conversations/:id/messages/:msgId', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not allowed.' });
  const msg = (conv.messages || []).find((m: any) => m.id === req.params.msgId);
  if (!msg) return void res.status(404).json({ error: 'Message not found.' });
  if (msg.senderId !== me.uid) return void res.status(403).json({ error: 'You can only edit your own messages.' });
  const nextText = String(req.body?.text || '').trim().slice(0, 2000);
  if (!nextText) return void res.status(400).json({ error: 'Message text cannot be empty.' });
  msg.text = nextText;
  msg.editedAt = new Date().toISOString();
  const last = conv.messages[conv.messages.length - 1];
  if (last && last.id === msg.id) {
    conv.lastMessageText = nextText.slice(0, 140);
  }
  saveDB();
  res.json({ message: msg });
});

app.post('/api/conversations/:id/messages/:msgId/react', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  const msg = (conv.messages || []).find((m: any) => m.id === req.params.msgId);
  if (!msg) return void res.status(404).json({ error: 'Message not found.' });
  const emoji = String(req.body?.emoji || '').trim().slice(0, 8);
  if (!emoji) return void res.status(400).json({ error: 'Choose an emoji reaction.' });
  msg.reactions = msg.reactions && typeof msg.reactions === 'object' ? msg.reactions : {};
  const list: string[] = Array.isArray(msg.reactions[emoji]) ? msg.reactions[emoji] : [];
  const idx = list.indexOf(me.uid);
  if (idx >= 0) list.splice(idx, 1);
  else list.push(me.uid);
  if (list.length === 0) delete msg.reactions[emoji];
  else msg.reactions[emoji] = list;
  saveDB();
  for (const uid of conv.memberIds || []) {
    sendToUser(uid, {
      type: 'chat:reaction',
      conversationId: conv.id,
      messageId: msg.id,
      reactions: msg.reactions,
    });
  }
  res.json({ ok: true, messageId: msg.id, reactions: msg.reactions });
});

app.delete('/api/conversations/:id/messages/:msgId', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not allowed.' });
  const idx = (conv.messages || []).findIndex((m: any) => m.id === req.params.msgId && (m.senderId === me.uid || isAdminUser(me)));
  if (idx === -1) return void res.status(403).json({ error: 'Cannot delete this message.' });
  conv.messages.splice(idx, 1);
  saveDB();
  res.json({ ok: true });
});

app.get('/api/notifications', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  res.json({
    notifications: db.notifications.filter((n) => n.recipientId === me.uid && n.type !== 'message'),
  });
});
app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  db.notifications.forEach((n) => {
    if (n.recipientId === me.uid) n.isRead = true;
  });
  saveDB();
  res.json({ ok: true });
});
app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const n = db.notifications.find((x) => x.id === req.params.id && x.recipientId === me.uid);
  if (n) {
    n.isRead = true;
    saveDB();
  }
  res.json({ ok: true });
});

app.get('/api/communities', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const visible = db.communities.filter(
    (c) =>
      !c.isPrivate ||
      c.creatorId === me.uid ||
      (Array.isArray(c.memberIds) && c.memberIds.includes(me.uid)) ||
      isAdminUser(me)
  );
  res.json({ communities: visible });
});
app.post('/api/communities', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const c = {
    id: `cm_${crypto.randomUUID()}`,
    name: String(req.body?.name || '').slice(0, 80),
    description: String(req.body?.description || '').slice(0, 400),
    category: String(req.body?.category || 'Lifestyle'),
    creatorId: me.uid,
    isPrivate: Boolean(req.body?.isPrivate),
    memberIds: [me.uid],
    membersCount: 1,
    createdAt: new Date().toISOString(),
  };
  db.communities.unshift(c);
  saveDB();
  res.status(201).json({ community: c });
});
app.post('/api/communities/:id/join', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const c = db.communities.find((x) => x.id === req.params.id);
  if (!c) return void res.status(404).json({ error: 'Not found.' });
  c.memberIds = c.memberIds || [];
  const idx = c.memberIds.indexOf(me.uid);
  if (idx >= 0) {
    c.memberIds.splice(idx, 1);
    c.membersCount = Math.max(0, c.membersCount - 1);
  } else {
    c.memberIds.push(me.uid);
    c.membersCount += 1;
  }
  saveDB();
  res.json({ community: c });
});
app.post('/api/communities/:id/topics', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const c = db.communities.find((x) => x.id === req.params.id);
  if (!c) return void res.status(404).json({ error: 'Community not found.' });
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 600);
  if (!title || !body) return void res.status(400).json({ error: 'Enter a topic title and message.' });
  c.topics = c.topics || [];
  const topic = {
    id: `tp_${crypto.randomUUID()}`,
    authorId: me.uid,
    authorName: me.displayName,
    authorUsername: me.username,
    authorPhotoUrl: me.photoUrl || '',
    title,
    body,
    likesCount: 0,
    createdAt: new Date().toISOString(),
  };
  c.topics.unshift(topic);
  addVibe(me.uid, 'conversations', 3);
  saveDB();
  res.status(201).json({ topic, community: c });
});
app.post('/api/communities/:id/topics/:topicId/like', requireAuth, (req, res) => {
  const c = db.communities.find((x) => x.id === req.params.id);
  if (!c) return void res.status(404).json({ error: 'Not found.' });
  const t = (c.topics || []).find((x: any) => x.id === req.params.topicId);
  if (!t) return void res.status(404).json({ error: 'Topic not found.' });
  t.likesCount = (t.likesCount || 0) + 1;
  saveDB();
  res.json({ likesCount: t.likesCount });
});

app.get('/api/challenges', requireAuth, (_req, res) => res.json({ challenges: db.challenges }));
app.post('/api/challenges', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const cadence = req.body?.cadence || 'daily';
  const days = cadence === 'daily' ? 1 : cadence === 'weekly' ? 7 : 14;
  const ch = {
    id: `ch_${crypto.randomUUID()}`,
    title: String(req.body?.title || '').slice(0, 100),
    description: String(req.body?.description || '').slice(0, 500),
    category: String(req.body?.category || 'Creativity'),
    cadence,
    creatorId: me.uid,
    entriesCount: 0,
    status: 'active',
    endsAt: new Date(Date.now() + days * 24 * 3600 * 1000).toISOString(),
    createdAt: new Date().toISOString(),
  };
  db.challenges.unshift(ch);
  saveDB();
  res.status(201).json({ challenge: ch });
});
app.post('/api/challenges/:id/join', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const ch = db.challenges.find((x) => x.id === req.params.id);
  if (!ch) return void res.status(404).json({ error: 'Not found.' });
  ch.entriesCount += 1;
  addVibe(me.uid, 'creativity', 4);
  saveDB();
  res.json({ challenge: ch });
});

app.get('/api/events', requireAuth, (_req, res) => res.json({ events: db.events }));
app.post('/api/events', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const ev = {
    id: `ev_${crypto.randomUUID()}`,
    title: String(req.body?.title || '').slice(0, 120),
    description: String(req.body?.description || '').slice(0, 500),
    category: String(req.body?.category || 'Music'),
    startsAt: String(req.body?.startsAt || new Date().toISOString()),
    hostName: me.displayName,
    creatorId: me.uid,
    status: 'scheduled',
    createdAt: new Date().toISOString(),
  };
  db.events.unshift(ev);
  saveDB();
  res.status(201).json({ event: ev });
});
app.delete('/api/events/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const idx = db.events.findIndex((x) => x.id === req.params.id);
  if (idx === -1) return void res.status(404).json({ error: 'Not found.' });
  if (db.events[idx].creatorId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  db.events.splice(idx, 1);
  saveDB();
  res.json({ ok: true });
});

app.get('/api/memories', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  res.json({ memories: db.memories.filter((m) => m.ownerId === me.uid) });
});
app.post('/api/memories', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const m = {
    id: `mem_${crypto.randomUUID()}`,
    ownerId: me.uid,
    title: String(req.body?.title || '').slice(0, 100),
    note: String(req.body?.note || '').slice(0, 500),
    collection: String(req.body?.collection || 'Favorites').slice(0, 60),
    mediaUrl: String(req.body?.mediaUrl || '').slice(0, 600),
    momentDate: String(req.body?.momentDate || ''),
    isPrivate: true,
    createdAt: new Date().toISOString(),
  };
  db.memories.unshift(m);
  saveDB();
  res.status(201).json({ memory: m });
});
app.delete('/api/memories/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const idx = db.memories.findIndex((m) => m.id === req.params.id && m.ownerId === me.uid);
  if (idx >= 0) {
    db.memories.splice(idx, 1);
    saveDB();
  }
  res.json({ ok: true });
});

app.post('/api/reports', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const report = {
    id: `rp_${crypto.randomUUID()}`,
    reporterId: me.uid,
    targetType: String(req.body?.targetType || 'post'),
    targetId: String(req.body?.targetId || ''),
    reason: String(req.body?.reason || '').slice(0, 400),
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  db.reports.unshift(report);
  saveDB();
  res.status(201).json({ report });
});

// Ads & Payment Orders (3 FREE ads per account, or purchase paid ad anytime via MoMo 0796320983 / Airtel Money 0724128689)
app.get('/api/ads', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const list = (db.adOrders || []).filter((a) => a.ownerId === me.uid || isAdminUser(me));
  res.json({ ads: list, freeAdsUsed: me.freeAdsUsed || 0, freeAdsLimit: 3 });
});
app.get('/api/ads/feed', requireAuth, (_req, res) => {
  const active = (db.adOrders || [])
    .filter((a) => a.status === 'active')
    .map((a) => ({
      id: a.id,
      ownerId: a.ownerId,
      ownerUsername: a.ownerUsername,
      title: a.title,
      body: a.body,
      targetUrl: a.targetUrl,
      mediaUrl: a.mediaUrl,
      mediaType: a.mediaType || (a.mediaUrl ? (/\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(a.mediaUrl) ? 'video' : 'image') : 'none'),
      paymentMethod: a.paymentMethod,
      amountRwf: a.amountRwf,
      status: a.status,
      createdAt: a.createdAt,
    }));
  res.json({ ads: active });
});
app.post('/api/ads', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 100);
  const body = String(b.body || '').trim().slice(0, 400);
  if (!title || !body) return void res.status(400).json({ error: 'Enter an ad title and description.' });

  const used = me.freeAdsUsed || 0;
  const skipFree = Boolean(b.skipFree);
  const isFree = !skipFree && used < 3;
  let paymentMethod: 'free' | 'momo' | 'airtel' | 'card_later' = 'free';
  let paymentNumber = '';
  let paymentRef = '';
  let amountRwf = 0;
  let status: 'active' | 'pending_review' = 'active';

  if (isFree) {
    me.freeAdsUsed = used + 1;
  } else {
    paymentMethod = b.paymentMethod === 'airtel' ? 'airtel' : b.paymentMethod === 'card_later' ? 'card_later' : 'momo';
    if (paymentMethod === 'card_later') {
      return void res.status(400).json({ error: 'Credit card payments are coming soon. Please use Mobile Money (0796320983) or Airtel Money (0724128689).' });
    }
    paymentNumber = paymentMethod === 'airtel' ? '0724128689' : '0796320983';
    paymentRef = String(b.paymentRef || '').trim().slice(0, 80);
    if (!paymentRef) {
      return void res.status(400).json({ error: `Enter your payment transaction reference after paying to ${paymentNumber}.` });
    }
    amountRwf = Number(b.amountRwf) || 1000;
    status = 'pending_review';
  }

  const rawMediaUrl = String(b.mediaUrl || '').trim().slice(0, 600);
  const rawMediaType = b.mediaType === 'video' ? 'video' : b.mediaType === 'image' ? 'image' : rawMediaUrl ? (/\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(rawMediaUrl) ? 'video' : 'image') : 'none';

  const order = {
    id: `ad_${crypto.randomUUID()}`,
    ownerId: me.uid,
    ownerUsername: me.username,
    title,
    body,
    targetUrl: String(b.targetUrl || '').slice(0, 300),
    mediaUrl: rawMediaUrl,
    mediaType: rawMediaUrl ? rawMediaType : 'none',
    paymentMethod,
    paymentNumber,
    paymentRef,
    amountRwf,
    status,
    createdAt: new Date().toISOString(),
  };
  db.adOrders = db.adOrders || [];
  db.adOrders.unshift(order);
  saveDB();
  res.status(201).json({ ad: order, freeAdsUsed: me.freeAdsUsed || 0 });
});

// Help Center Q&A
app.get('/api/help/questions', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const list = (db.helpQuestions || []).filter((q) => q.userId === me.uid || isAdminUser(me));
  res.json({ questions: list });
});
app.post('/api/help/questions', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const question = String(req.body?.question || '').trim().slice(0, 500);
  if (question.length < 4) return void res.status(400).json({ error: 'Please enter a slightly longer question.' });
  const answer = typeof req.body?.autoAnswer === 'string' ? req.body.autoAnswer.trim().slice(0, 800) : '';
  const item = {
    id: `hq_${crypto.randomUUID()}`,
    userId: me.uid,
    username: me.username,
    question,
    answer: answer || undefined,
    status: answer ? 'answered' : 'open',
    createdAt: new Date().toISOString(),
  };
  db.helpQuestions = db.helpQuestions || [];
  db.helpQuestions.unshift(item);
  saveDB();
  res.status(201).json({ item });
});

// Share App vibeScore (+10 pts, 30s cooldown to prevent accidental spam)
app.post('/api/vibe/share-app', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const lastMs = me.lastShareRewardAt ? new Date(me.lastShareRewardAt).getTime() : 0;
  if (Date.now() - lastMs < 30_000) {
    return void res.json({ awarded: 0, vibeScore: me.vibeScore || 0, cooldown: true });
  }
  me.lastShareRewardAt = new Date().toISOString();
  addVibe(me.uid, 'social', 10);
  saveDB();
  res.json({ awarded: 10, vibeScore: me.vibeScore || 0 });
});

// Competitive Games Rewards & Leaderboard
app.get('/api/games/leaderboard', requireAuth, (_req, res) => {
  const leaders = db.accounts
    .filter((a) => !a.deactivated && a.status !== 'suspended')
    .map((a) => ({
      uid: a.uid,
      displayName: a.displayName,
      username: a.username,
      photoUrl: a.photoUrl || '',
      isVerified: Boolean(a.isVerified),
      vibeScore: a.vibeScore || 0,
      gamesPlayed: a.gameStats?.gamesPlayed || 0,
      wins: a.gameStats?.wins || 0,
      gameVibeEarned: a.gameStats?.gameVibeEarned || 0,
      chessRating: a.gameStats?.chessRating || 1200,
      connect4Wins: a.gameStats?.connect4Wins || 0,
      driftBest: a.gameStats?.driftBest || 0,
    }))
    .sort((a, b) => b.gameVibeEarned - a.gameVibeEarned || b.chessRating - a.chessRating || b.vibeScore - a.vibeScore)
    .slice(0, 15);
  res.json({ leaders });
});

app.post('/api/games/reward', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const b = req.body || {};
  const game = String(b.game || '');
  if (!['chess', 'connect4', 'neural_drift'].includes(game)) {
    return void res.status(400).json({ error: 'Unknown game.' });
  }

  const now = Date.now();
  const lastMs = me.lastGameRewardAt ? new Date(me.lastGameRewardAt).getTime() : 0;
  const stats = me.gameStats || {
    gamesPlayed: 0,
    wins: 0,
    gameVibeEarned: 0,
    chessWins: 0,
    chessRating: 1200,
    connect4Wins: 0,
    matrixBest: 0,
    driftBest: 0,
  };
  if (typeof stats.connect4Wins !== 'number') stats.connect4Wins = 0;

  let pts = 0;
  const score = Math.max(0, Math.min(1_000_000, Math.floor(Number(b.score) || 0)));
  const outcome = String(b.outcome || '');
  const difficulty = String(b.difficulty || 'tactical');

  if (game === 'chess') {
    if (outcome === 'win') {
      pts = difficulty === 'master' ? 9 : difficulty === 'tactical' ? 6 : 4;
      stats.wins += 1;
      stats.chessWins += 1;
      stats.chessRating += difficulty === 'master' ? 24 : difficulty === 'tactical' ? 16 : 10;
    } else if (outcome === 'draw') {
      pts = difficulty === 'master' ? 3 : 2;
      stats.chessRating += 3;
    } else {
      pts = score >= 12 ? 1 : 0;
      stats.chessRating = Math.max(800, stats.chessRating - 8);
    }
  } else if (game === 'connect4') {
    if (outcome === 'win') {
      pts = difficulty === 'master' ? 6 : difficulty === 'tactical' ? 4 : 2;
      stats.wins += 1;
      stats.connect4Wins += 1;
    } else if (outcome === 'draw') {
      pts = 1;
    } else {
      pts = 0;
    }
  } else if (game === 'neural_drift') {
    if (score > stats.driftBest) stats.driftBest = score;
    if (score >= 5000) pts = 6;
    else if (score >= 2500) pts = 4;
    else if (score >= 1000) pts = 2;
    else if (score >= 400) pts = 1;
    else pts = 0;
  }

  // Cooldown anti-spam (max 1 reward every 15 seconds) + daily cap (max 150 game vibe/day)
  const todayKey = new Date().toISOString().slice(0, 10);
  if (me.dailyGameVibeDate !== todayKey) {
    me.dailyGameVibeDate = todayKey;
    me.dailyGameVibePts = 0;
  }
  const remainingDaily = Math.max(0, 150 - (me.dailyGameVibePts || 0));
  if (now - lastMs < 15_000 || (pts > 0 && remainingDaily === 0)) {
    me.gameStats = stats;
    saveDB();
    return void res.json({
      awarded: 0,
      vibeScore: me.vibeScore || 0,
      gameStats: stats,
      cooldown: now - lastMs < 15_000,
      dailyCapReached: remainingDaily === 0,
    });
  }

  const awarded = Math.min(pts, remainingDaily);
  stats.gamesPlayed += 1;
  stats.gameVibeEarned += awarded;
  me.dailyGameVibePts = (me.dailyGameVibePts || 0) + awarded;
  me.gameStats = stats;
  me.lastGameRewardAt = new Date().toISOString();
  if (awarded > 0) addVibe(me.uid, 'creativity', awarded);
  saveDB();

  res.json({ awarded, vibeScore: me.vibeScore || 0, gameStats: stats });
});

// Admin Centre Endpoints (Full platform visibility & control)
app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  res.json({
    users: db.accounts.map((a) => sanitizeAccount(a, true)),
    posts: db.posts,
    stories: db.stories,
    conversations: db.conversations,
    faceoffs: db.faceoffs.map(enrichFaceOffVoters),
    reports: db.reports,
    announcements: db.announcements,
    adOrders: db.adOrders || [],
    auditLogs: db.auditLogs,
    securityEvents: (db.securityEvents || []).slice(0, 200),
    securitySummary: getSecuritySummary(),
    counts: {
      faceoffs: db.faceoffs.length,
      communities: db.communities.length,
      liveSessions: db.liveSessions.length,
      conversations: db.conversations.length,
      stories: db.stories.length,
      adOrders: (db.adOrders || []).length,
    },
  });
});

app.patch('/api/admin/ads/:id', requireAdmin, (req, res) => {
  const admin = (req as any).user as StoredAccount;
  const ad = (db.adOrders || []).find((x) => x.id === req.params.id);
  if (!ad) return void res.status(404).json({ error: 'Not found.' });
  ad.status = ['active', 'pending_review', 'rejected'].includes(req.body?.status) ? req.body.status : 'active';
  pushAudit(admin, `Marked ad ${ad.status}`, 'adOrder', ad.id, ad.title);
  saveDB();
  res.json({ ad });
});

app.patch('/api/admin/users/:uid', requireAdmin, async (req, res) => {
  const admin = (req as any).user as StoredAccount;
  const target = db.accounts.find((a) => a.uid === req.params.uid);
  if (!target) return void res.status(404).json({ error: 'Not found.' });
  if (['active', 'restricted', 'suspended'].includes(req.body?.status)) {
    target.status = req.body.status;
    pushAudit(admin, `Set user status to ${target.status}`, 'user', target.uid, `@${target.username}`);
  }
  if (typeof req.body?.isVerified === 'boolean') {
    target.isVerified = req.body.isVerified;
    pushAudit(admin, target.isVerified ? 'Verified account' : 'Unverified account', 'user', target.uid, `@${target.username}`);
  }
  if (admin.role === 'super_admin' && ['super_admin', 'admin', 'moderator', 'support', 'member'].includes(req.body?.role)) {
    target.role = req.body.role;
    markAccountRoleUpdated(target.uid);
    pushAudit(admin, `Assigned role ${target.role}`, 'admin_role', target.uid, `@${target.username}`);
  }
  target.updatedAt = new Date().toISOString();
  saveDB();
  await flushStorage().catch(() => {});
  res.json({ user: sanitizeAccount(target) });
});

// No-email password recovery request: sends a request to Admin Centre without revealing account existence
app.post('/api/auth/request-admin-reset', recoveryLimiter, (req: Request, res: Response) => {
  const rawIdentifier = String(req.body?.identifier || '').trim().slice(0, 120);
  const note = String(req.body?.note || '').trim().slice(0, 300);
  if (!rawIdentifier || rawIdentifier.length < 3) {
    res.status(400).json({ error: 'Enter your username, email, or phone number.' });
    return;
  }
  const matched = findAccountByIdentifier(rawIdentifier);
  if (!db.helpQuestions) db.helpQuestions = [];
  const now = new Date().toISOString();
  db.helpQuestions.unshift({
    id: `hq_${crypto.randomUUID()}`,
    userId: matched?.uid || 'guest',
    userName: matched?.displayName || rawIdentifier,
    username: matched?.username || '',
    category: 'password_reset',
    question: `Password reset request for "${rawIdentifier}"${note ? ` — ${note}` : ''}`,
    status: 'open',
    createdAt: now,
  });
  pushSecurityEvent(req, 'password_recovery_attempt', {
    actorUid: matched?.uid,
    username: matched?.username,
    summary: matched
      ? `Admin password reset requested for @${matched.username}`
      : 'Admin password reset requested for unmatched identifier',
  });
  saveDB();
  res.json({
    ok: true,
    message:
      'Your reset request was sent to the TeenConnect admin team. Contact an admin to receive a temporary password — no email is sent.',
  });
});

// Admin / Super Admin direct password reset (for no-email deployments)
app.post('/api/admin/users/:uid/reset-password', requireAdmin, (req: Request, res: Response) => {
  const admin = (req as any).user as StoredAccount;
  const target = db.accounts.find((a) => a.uid === req.params.uid);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.role === 'super_admin' && admin.role !== 'super_admin') {
    res.status(403).json({ error: 'Only a super admin can reset another super admin password.' });
    return;
  }
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'Temporary password must be at least 6 characters.' });
    return;
  }
  target.passwordHash = hashPassword(newPassword);
  target.tokenVersion = (target.tokenVersion || 0) + 1;
  target.updatedAt = new Date().toISOString();
  revokeAllUserSessions(target.uid);
  pushAudit(admin, 'Reset user password', 'user', target.uid, `@${target.username}`);
  pushSecurityEvent(req, 'password_reset_completed', {
    actorUid: target.uid,
    username: target.username,
    summary: `Password reset by admin @${admin.username} for @${target.username}`,
  });
  saveDB();
  res.json({
    ok: true,
    message: `Password reset for @${target.username}. All previous sessions were signed out.`,
  });
});

app.patch('/api/admin/reports/:id', requireAdmin, (req, res) => {
  const admin = (req as any).user as StoredAccount;
  const r = db.reports.find((x) => x.id === req.params.id);
  if (!r) return void res.status(404).json({ error: 'Not found.' });
  r.status = req.body?.status || 'resolved';
  pushAudit(admin, `Marked report ${r.status}`, 'report', r.id);
  saveDB();
  res.json({ report: r });
});

app.post('/api/admin/announcements', requireAdmin, (req, res) => {
  const admin = (req as any).user as StoredAccount;
  const ann = {
    id: `an_${crypto.randomUUID()}`,
    title: String(req.body?.title || '').slice(0, 120),
    body: String(req.body?.body || '').slice(0, 1000),
    category: req.body?.category || 'update',
    authorId: admin.uid,
    createdAt: new Date().toISOString(),
  };
  db.announcements.unshift(ann);
  pushAudit(admin, 'Published announcement', 'announcement', ann.id, ann.title);
  saveDB();
  res.status(201).json({ announcement: ann });
});

// ------------------------------------------------------------
// Smart Multi-Field Search & Personalized Discovery
// (NEVER reads or analyzes private messages!)
// ------------------------------------------------------------
function fuzzyMatchScore(text: string, query: string): number {
  const hay = String(text || '').toLowerCase();
  const q = String(query || '').toLowerCase().trim();
  if (!hay || !q) return 0;
  if (hay === q) return 100;
  if (hay.startsWith(q)) return 75;
  const words = hay.split(/[\s,._\-@#]+/);
  if (words.some((w) => w.startsWith(q))) return 55;
  if (hay.includes(q)) return 40;
  // Subsequence fuzzy check for minor typos/abbreviations
  let qi = 0;
  for (let i = 0; i < hay.length && qi < q.length; i++) {
    if (hay[i] === q[qi]) qi += 1;
  }
  if (qi === q.length && q.length >= 2) return 18;
  return 0;
}

app.get('/api/search', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const searchCfg = db.settings?.searchConfig || DEFAULT_SETTINGS.searchConfig;
  if (searchCfg.enabled === false) {
    res.json({ users: [], posts: [], reels: [], stories: [], groups: [], query: '' });
    return;
  }
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 80);
  const type = String(req.query.type || 'all').toLowerCase();
  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));
  const myInterests = new Set((me.interests || []).map((i) => i.toLowerCase()));

  const include = (k: string) => type === 'all' || type === k;

  // People search across username, firstName, lastName, displayName, bio, interests
  const users = include('people')
    ? db.accounts
        .filter((a) => {
          if (a.status !== 'active' || a.deactivated) return false;
          if (a.uid !== me.uid && isBlockedBetween(me.uid, a.uid)) return false;
          return true;
        })
        .map((a) => {
          let score = 0;
          if (!q) {
            score = (myFollows.has(a.uid) ? 20 : 0) + Math.min(20, (a.followersCount || 0) * 2) + (a.isVerified ? 5 : 0);
          } else {
            const fullName = `${a.firstName || ''} ${a.lastName || ''}`.trim();
            score = Math.max(
              fuzzyMatchScore(a.username, q) * 1.4,
              fuzzyMatchScore(a.displayName, q) * 1.3,
              fuzzyMatchScore(fullName, q) * 1.25,
              fuzzyMatchScore(a.firstName || '', q) * 1.15,
              fuzzyMatchScore(a.lastName || '', q) * 1.1
            );
            if (searchCfg.includeBioAndInterests !== false) {
              score += fuzzyMatchScore(a.bio || '', q) * 0.45;
              if ((a.interests || []).some((i) => fuzzyMatchScore(i, q) > 0)) {
                score += 22;
              }
            }
            if (score > 0 && myFollows.has(a.uid)) score += 12;
          }
          if (score > 0 && (a.interests || []).some((i) => myInterests.has(i.toLowerCase()))) {
            score += 6;
          }
          return { acc: a, score };
        })
        .filter((x) => !q || x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 20)
        .map((x) => sanitizeAccount(x.acc, false, me.uid))
    : [];

  const enrichPost = (p: Record<string, any>) => {
    const authorAcc = db.accounts.find((a) => a.uid === p.authorId);
    return {
      ...p,
      authorPhotoUrl: authorAcc ? authorAcc.photoUrl || '' : p.authorPhotoUrl,
      authorName: authorAcc ? authorAcc.displayName : p.authorName,
      authorUsername: authorAcc ? authorAcc.username : p.authorUsername,
      authorVibeScore: authorAcc?.vibeScore || 0,
      authorIsVerified: Boolean(authorAcc?.isVerified),
    };
  };

  const searchablePosts = db.posts.filter((p) => {
    if (p.status !== 'active') return false;
    const author = db.accounts.find((a) => a.uid === p.authorId);
    return canViewAuthorContent(me, author);
  });

  const matchPostScore = (p: Record<string, any>) => {
    if (!q) return (p.likesCount || 0) + (p.commentsCount || 0) * 2;
    const tags = Array.isArray(p.tags) ? p.tags.join(' ') : '';
    return Math.max(
      fuzzyMatchScore(p.content || '', q) * 1.1,
      fuzzyMatchScore(p.category || '', q) * 0.9,
      fuzzyMatchScore(p.authorUsername || '', q) * 0.95,
      fuzzyMatchScore(p.authorName || '', q) * 0.85,
      fuzzyMatchScore(tags, q) * 1.0
    );
  };

  const posts = include('posts')
    ? searchablePosts
        .filter((p) => p.kind !== 'reel')
        .map((p) => ({ p, score: matchPostScore(p) }))
        .filter((x) => !q || x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 15)
        .map((x) => enrichPost(x.p))
    : [];

  const reels = include('reels')
    ? searchablePosts
        .filter((p) => p.kind === 'reel')
        .map((p) => ({ p, score: matchPostScore(p) }))
        .filter((x) => !q || x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 12)
        .map((x) => enrichPost(x.p))
    : [];

  const now = Date.now();
  const stories =
    include('stories') && searchCfg.includeStories !== false
      ? db.stories
          .filter((s) => {
            if (s.status !== 'active' || new Date(s.expiresAt).getTime() <= now) return false;
            const author = db.accounts.find((a) => a.uid === s.authorId);
            return canViewAuthorContent(me, author);
          })
          .map((s) => ({
            s,
            score: q
              ? Math.max(
                  fuzzyMatchScore(s.caption || '', q),
                  fuzzyMatchScore(s.authorUsername || '', q),
                  fuzzyMatchScore(s.authorName || '', q),
                  fuzzyMatchScore(s.dailyDropTheme || '', q)
                )
              : 10,
          }))
          .filter((x) => !q || x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 10)
          .map((x) => enrichStoryForViewer(x.s, me))
      : [];

  const groups =
    include('groups') && searchCfg.includeGroups !== false
      ? db.communities
          .map((c) => ({
            c,
            score: q
              ? Math.max(
                  fuzzyMatchScore(c.name || '', q) * 1.3,
                  fuzzyMatchScore(c.description || '', q) * 0.8,
                  fuzzyMatchScore(c.category || '', q) * 0.9
                )
              : (c.membersCount || 0) + 1,
          }))
          .filter((x) => !q || x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 10)
          .map((x) => x.c)
      : [];

  res.json({ query: q, type, users, posts, reels, stories, groups });
});

app.get('/api/discover', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const recCfg = db.settings?.recommendationConfig || DEFAULT_SETTINGS.recommendationConfig;
  const usePersonalization = recCfg.enabled !== false && me.personalizationEnabled !== false;
  const myFollows = new Set(db.follows.filter((f) => f.followerId === me.uid).map((f) => f.targetId));
  const myInterests = new Set((me.interests || []).map((i) => i.toLowerCase()));
  const sig = ensureEngagementSignals(me);
  const now = Date.now();

  const enrichPost = (p: Record<string, any>) => {
    const authorAcc = db.accounts.find((a) => a.uid === p.authorId);
    return {
      ...p,
      authorPhotoUrl: authorAcc ? authorAcc.photoUrl || '' : p.authorPhotoUrl,
      authorName: authorAcc ? authorAcc.displayName : p.authorName,
      authorUsername: authorAcc ? authorAcc.username : p.authorUsername,
      authorVibeScore: authorAcc?.vibeScore || 0,
      authorIsVerified: Boolean(authorAcc?.isVerified),
    };
  };

  const visiblePosts = db.posts.filter((p) => {
    if (p.status !== 'active') return false;
    if (sig.hiddenIds.includes(p.id)) return false;
    const author = db.accounts.find((a) => a.uid === p.authorId);
    return canViewAuthorContent(me, author);
  });

  const scorePost = (p: Record<string, any>): number => {
    const ageHours = Math.max(0.5, (now - new Date(p.createdAt).getTime()) / 3600000);
    const recencyBoost = 24 / (ageHours + 4);
    const engagementBoost =
      (p.likesCount || 0) * 1.8 + (p.commentsCount || 0) * 3.0 + (p.savesCount || 0) * 2.5 + (p.repostsCount || 0) * 2.2;
    let score = recCfg.boostTrending !== false ? recencyBoost * 3 + engagementBoost : recencyBoost * 3;
    if (usePersonalization) {
      const cat = String(p.category || '').toLowerCase();
      if (recCfg.boostFollowing !== false && myFollows.has(p.authorId)) score += 18;
      if (recCfg.boostInterests !== false && myInterests.has(cat)) score += 14;
      if (recCfg.boostEngagement !== false) {
        score += Math.min(20, (sig.likedCategories[cat] || 0) * 2.5);
        score += Math.min(25, (sig.savedCategories[cat] || 0) * 3.5);
        score += Math.min(20, (sig.sharedCategories[cat] || 0) * 3);
        score += Math.min(18, (sig.watchedReelCategories[cat] || 0) * 2);
        score += Math.min(22, (sig.likedAuthorIds[p.authorId] || 0) * 2.8);
      }
    }
    return score;
  };

  const forYou = [...visiblePosts]
    .filter((p) => p.kind !== 'reel')
    .sort((a, b) => scorePost(b) - scorePost(a))
    .slice(0, 30)
    .map(enrichPost);

  const trending = [...visiblePosts]
    .sort((a, b) => {
      const engA = (a.likesCount || 0) * 2 + (a.commentsCount || 0) * 3 + (a.repostsCount || 0) * 3 + (a.savesCount || 0) * 2;
      const engB = (b.likesCount || 0) * 2 + (b.commentsCount || 0) * 3 + (b.repostsCount || 0) * 3 + (b.savesCount || 0) * 2;
      return engB - engA || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })
    .slice(0, 20)
    .map(enrichPost);

  const following = [...visiblePosts]
    .filter((p) => myFollows.has(p.authorId) || p.authorId === me.uid)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 30)
    .map(enrichPost);

  const recommendedReels = [...visiblePosts]
    .filter((p) => p.kind === 'reel')
    .sort((a, b) => scorePost(b) - scorePost(a))
    .slice(0, 12)
    .map(enrichPost);

  const suggestedAccounts = db.accounts
    .filter((a) => {
      if (a.uid === me.uid || a.status !== 'active' || a.deactivated) return false;
      if (myFollows.has(a.uid)) return false;
      if (isBlockedBetween(me.uid, a.uid)) return false;
      return true;
    })
    .map((a) => {
      const mutuals = getMutualFriendsInfo(me.uid, a.uid).count;
      const sharedInterests = (a.interests || []).filter((i) => myInterests.has(i.toLowerCase())).length;
      const score = (usePersonalization ? sharedInterests * 12 + mutuals * 15 : 0) + (a.followersCount || 0) * 2 + (a.isVerified ? 6 : 0);
      return { acc: a, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((x) => sanitizeAccount(x.acc, false, me.uid));

  const suggestedGroups = db.communities
    .filter((c) => !(Array.isArray(c.memberIds) && c.memberIds.includes(me.uid)))
    .map((c) => {
      const cat = String(c.category || '').toLowerCase();
      const score =
        (usePersonalization && myInterests.has(cat) ? 18 : 0) +
        (usePersonalization ? (sig.likedCategories[cat] || 0) * 2 : 0) +
        (c.membersCount || 0);
      return { c, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.c);

  res.json({
    personalizationEnabled: usePersonalization,
    forYou,
    trending,
    following,
    suggestedAccounts,
    recommendedReels,
    suggestedGroups,
  });
});

// ------------------------------------------------------------
// Super Admin System Status & Safe Project ZIP Export
// ------------------------------------------------------------
function getDirStats(dirPath: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  try {
    if (!fs.existsSync(dirPath)) return { files: 0, bytes: 0 };
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      if (entry.isFile()) {
        files += 1;
        bytes += fs.statSync(full).size;
      } else if (entry.isDirectory()) {
        const sub = getDirStats(full);
        files += sub.files;
        bytes += sub.bytes;
      }
    }
  } catch {
    // ignore read errors
  }
  return { files, bytes };
}

app.get('/api/admin/system-status', requireAdmin, (_req: Request, res: Response) => {
  pruneSessions();
  autoArchiveExpiredStories();
  const dbBytes = fs.existsSync(DB_FILE) ? fs.statSync(DB_FILE).size : 0;
  const uploadStats = getDirStats(UPLOADS_DIR);
  const now = Date.now();
  const activeSessions = (db.sessions || []).filter((s) => !s.revokedAt && s.expiresAt > now).length;
  const activeStories = db.stories.filter((s) => s.status === 'active' && new Date(s.expiresAt).getTime() > now).length;
  const archivedStories = db.stories.filter((s) => s.status === 'archived').length;
  const mem = process.memoryUsage();
  res.json({
    status: 'healthy',
    appVersion: db.settings?.appVersion || DEFAULT_SETTINGS.appVersion,
    buildId: SERVER_BUILD_ID,
    releaseNotes: db.settings?.releaseNotes || DEFAULT_SETTINGS.releaseNotes,
    publicAppUrl: db.settings?.publicAppUrl || DEFAULT_SETTINGS.publicAppUrl,
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
    storage: {
      databaseBytes: dbBytes,
      uploadsFiles: uploadStats.files,
      uploadsBytes: uploadStats.bytes,
      accounts: db.accounts.length,
      posts: db.posts.filter((p) => p.kind !== 'reel').length,
      reels: db.posts.filter((p) => p.kind === 'reel').length,
      activeStories,
      archivedStories,
      conversations: db.conversations.length,
      communities: db.communities.length,
      activeSessions,
    },
    providers: {
      aiConfigured: Boolean(getCleanGeminiKey()),
      emailConfigured: hasEmailProvider(),
      smsConfigured: hasSmsProvider(),
    },
    settings: {
      sessionConfig: db.settings?.sessionConfig || DEFAULT_SETTINGS.sessionConfig,
      storageConfig: db.settings?.storageConfig || DEFAULT_SETTINGS.storageConfig,
      searchConfig: db.settings?.searchConfig || DEFAULT_SETTINGS.searchConfig,
      recommendationConfig: db.settings?.recommendationConfig || DEFAULT_SETTINGS.recommendationConfig,
      pwaConfig: db.settings?.pwaConfig || DEFAULT_SETTINGS.pwaConfig,
    },
  });
});

app.get('/api/admin/export-backup', requireAdmin, async (req: Request, res: Response) => {
  const admin = (req as any).user as StoredAccount;
  if (admin.role !== 'super_admin') {
    res.status(403).json({ error: 'Only the Super Admin owner can export a full data backup.' });
    return;
  }
  const pgMediaCount = await listPostgresMediaCount();
  const payload = {
    exportedAt: new Date().toISOString(),
    storage: getStorageStatus(),
    pgMediaCount,
    note: 'Sessions and active reset tokens are excluded for safety. UIDs, password hashes, roles, content, and relationships are preserved.',
    accounts: db.accounts,
    follows: db.follows,
    posts: db.posts,
    stories: db.stories,
    moods: db.moods,
    faceoffs: db.faceoffs,
    liveSessions: db.liveSessions,
    conversations: db.conversations,
    notifications: db.notifications,
    communities: db.communities,
    challenges: db.challenges,
    events: db.events,
    memories: db.memories,
    reports: db.reports,
    announcements: db.announcements,
    auditLogs: db.auditLogs,
    aiThreads: db.aiThreads,
    moodPlaylists: db.moodPlaylists,
    adOrders: db.adOrders,
    helpQuestions: db.helpQuestions || [],
    settings: db.settings,
  };
  pushAudit(
    admin,
    'Exported safe database backup JSON',
    'system',
    'export-backup',
    `Accounts=${db.accounts.length}, Posts=${db.posts.length}`
  );
  saveDB();
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="teenconn-backup-${stamp}.json"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(JSON.stringify(payload, null, 2));
});

app.get('/api/admin/export-project', requireAdmin, (req: Request, res: Response) => {
  const admin = (req as any).user as StoredAccount;
  if (admin.role !== 'super_admin') {
    res.status(403).json({ error: 'Only the Super Admin owner can export project source code.' });
    return;
  }
  try {
    const result = createSafeProjectZip(ROOT_DIR);
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `teenconn-source-export-${stamp}.zip`;
    pushAudit(
      admin,
      'Exported safe project source ZIP',
      'system',
      'export-project',
      `Files=${result.filesCount}, Bytes=${result.buffer.length}`
    );
    saveDB();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('X-Export-Files-Count', String(result.filesCount));
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.buffer);
  } catch (err: any) {
    logEvent('error', 'project_export_failed', { message: err?.message || 'unknown' });
    res.status(500).json({ error: 'Could not generate project export archive.' });
  }
});

// AI Threads
app.get('/api/ai-threads', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  res.json({ threads: db.aiThreads.filter((t) => t.ownerId === me.uid) });
});
app.delete('/api/ai-threads/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const idx = db.aiThreads.findIndex((t) => t.id === req.params.id && t.ownerId === me.uid);
  if (idx >= 0) {
    db.aiThreads.splice(idx, 1);
    saveDB();
  }
  res.json({ ok: true });
});

// Ask Vox AI endpoint
const askVoxSchema = z.object({
  message: z.string().min(1).max(2000),
  threadId: z.string().max(128).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().min(1).max(4000) }))
    .max(20)
    .optional(),
  mode: z.enum(['general', 'study', 'caption', 'creative', 'translate']).optional(),
});

const ASK_VOX_INSTRUCTION =
  'You are Ask Vox, the fast, friendly AI assistant inside teenConn ("Ask anything. Discover more."). Give crisp, well-structured, accurate answers suitable for teenagers and young adults. When live web search helps, use it and cite key facts naturally.';

async function searchWikimediaImages(query: string): Promise<Array<{ url: string; title: string; sourceUrl: string }>> {
  try {
    const clean = query
      .replace(/\b(show me|give me|find me|search for|pictures? of|photos? of|images? of|draw|generate|create|an image|a photo|a picture)\b/gi, '')
      .trim()
      .slice(0, 80);
    if (!clean) return [];
    const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=4&gsrsearch=${encodeURIComponent(
      clean
    )}&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json&origin=*`;
    const resp = await fetch(endpoint, {
      headers: { 'User-Agent': 'teenConn-app/1.0' },
      signal: AbortSignal.timeout(3_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const pages = Object.values(data?.query?.pages || {}) as any[];
    const results: Array<{ url: string; title: string; sourceUrl: string }> = [];
    for (const p of pages) {
      const info = p?.imageinfo?.[0];
      if (!info?.mime?.startsWith('image/') || info.mime.includes('svg')) continue;
      const imgUrl = info.thumburl || info.url;
      if (!imgUrl) continue;
      results.push({
        url: imgUrl,
        title: String(p.title || clean).replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').slice(0, 60),
        sourceUrl: info.descriptionurl || imgUrl,
      });
      if (results.length >= 3) break;
    }
    return results;
  } catch {
    return [];
  }
}

app.post('/api/ask-vox', aiLimiter, async (req: Request, res: Response) => {
  const geminiClient = getGeminiClient();
  if (!geminiClient) {
    res.status(503).json({
      error:
        'Ask Vox is not configured yet. Add GEMINI_API_KEY (exact spelling) in Settings > Secrets or your server Environment Variables (e.g. Render → Environment) and redeploy.',
    });
    return;
  }
  const parsed = askVoxSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid message under 2,000 characters.' });
    return;
  }

  const { message, history = [], mode = 'general', threadId } = parsed.data;
  const wantsImages = /\b(image|images|photo|photos|pic|pics|picture|pictures|visual|look like|show me|wallpaper|logo|example of)\b/i.test(message);
  const modeHint =
    mode === 'study'
      ? 'Focus on a clear, concise step-by-step explanation.'
      : mode === 'caption'
      ? 'Offer 3-4 short, original, natural social caption options.'
      : mode === 'creative'
      ? 'Brainstorm fresh, doable creative project or video ideas concisely.'
      : mode === 'translate'
      ? 'Provide an accurate, natural translation with a brief tone note.'
      : 'Keep responses concise, quick to read, and helpful.';

  const contextLines = history.slice(-6).map((m) => `${m.role === 'user' ? 'User' : 'Ask Vox'}: ${m.text}`);
  const inputPrompt = [...(contextLines.length ? ['Previous conversation:', ...contextLines, ''] : []), `User: ${message}`].join('\n');
  const systemInstruction = `${ASK_VOX_INSTRUCTION} ${modeHint}`;

  const startedAt = Date.now();
  const HARD_DEADLINE_MS = 9_000;
  const remainingMs = () => Math.max(0, HARD_DEADLINE_MS - (Date.now() - startedAt));

  const isFatalAuthOrQuotaError = (err: unknown): boolean => {
    const s = Number((err as any)?.status || (err as any)?.statusCode || 0);
    const bodyText = String((err as any)?.body || '');
    const msg = `${String((err as any)?.message || '')} ${bodyText}`;
    return (
      s === 401 ||
      s === 403 ||
      s === 429 ||
      /api key not valid|api_key_invalid|unauthenticated|access_token_type_unsupported|permission_denied|quota|rate limit|resource_exhausted/i.test(
        msg
      )
    );
  };

  try {
    const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
      new Promise<T>((resolve, reject) => {
        if (ms <= 0) {
          reject(new Error('REQUEST_TIMEOUT'));
          return;
        }
        const timer = setTimeout(() => reject(new Error('REQUEST_TIMEOUT')), ms);
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          }
        );
      });

    const runInteraction = async () => {
      const shouldSearch =
        /\b(today|latest|news|current|weather|score|price|who won|release date|2025|2026|2027|search|update)\b/i.test(
          message
        );

      // For real-time/current-info queries, try fast grounded search first (capped at 5.5s)
      if (shouldSearch) {
        try {
          return await withTimeout(
            geminiClient.interactions.create({
              model: 'gemini-helium',
              input: inputPrompt,
              system_instruction: systemInstruction,
              tools: [{ type: 'google_search' }],
              generation_config: { thinking_level: 'minimal' },
              store: false,
            }),
            Math.min(5_500, remainingMs())
          );
        } catch (searchErr: unknown) {
          if (isFatalAuthOrQuotaError(searchErr)) throw searchErr;
          console.warn('Ask Vox search skipped (slow/failed):', String((searchErr as any)?.message || searchErr));
        }
      }

      // Primary fast path: gemini-3.5-flash-lite with minimal (zero) thinking for ~1-6s replies
      try {
        return await withTimeout(
          geminiClient.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: inputPrompt,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'minimal' },
            store: false,
          }),
          Math.min(shouldSearch ? remainingMs() : 6_000, remainingMs())
        );
      } catch (liteErr: unknown) {
        if (isFatalAuthOrQuotaError(liteErr)) throw liteErr;
        const left = remainingMs();
        if (left < 1_500) throw liteErr;
        console.warn('Ask Vox flash-lite slow/failed, falling back to helium:', String((liteErr as any)?.message || liteErr));
        return await withTimeout(
          geminiClient.interactions.create({
            model: 'gemini-helium',
            input: inputPrompt,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'minimal' },
            store: false,
          }),
          left
        );
      }
    };

    const [interaction, images] = await Promise.all([
      runInteraction(),
      wantsImages ? searchWikimediaImages(message) : Promise.resolve([]),
    ]);

    const reply = interaction.output_text?.trim();
    if (!reply) return void res.status(502).json({ error: 'Ask Vox returned an empty reply.' });

    // Extract grounded web search sources
    const sourceMap = new Map<string, { url: string; title?: string }>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !sourceMap.has(ann.url)) {
                sourceMap.set(ann.url, { url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }
    const sources = Array.from(sourceMap.values()).slice(0, 6);

    const me = getSessionUser(req);
    let savedThreadId = threadId;
    if (me) {
      const now = new Date().toISOString();
      const pair = [
        { role: 'user', text: message, ts: now },
        { role: 'assistant', text: reply, ts: now, sources, images },
      ];
      if (threadId) {
        const th = db.aiThreads.find((t) => t.id === threadId && t.ownerId === me.uid);
        if (th) {
          th.messages = [...(th.messages || []), ...pair].slice(-80);
          th.updatedAt = now;
        }
      } else {
        savedThreadId = `ai_${crypto.randomUUID()}`;
        db.aiThreads.unshift({
          id: savedThreadId,
          ownerId: me.uid,
          title: message.slice(0, 60),
          messages: pair,
          updatedAt: now,
        });
      }
      saveDB();
    }

    res.json({
      reply,
      sources,
      images,
      model: 'Ask Vox AI',
      threadId: savedThreadId,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err: unknown) {
    const rawMsg = String((err as any)?.message || '');
    const bodyMsg = String((err as any)?.body || '');
    const combined = `${rawMsg} ${bodyMsg}`;
    const status = Number((err as any)?.status || (err as any)?.statusCode || 0);
    console.error('Ask Vox API error:', combined.slice(0, 400) || err);
    if (rawMsg === 'REQUEST_TIMEOUT') {
      res.status(504).json({ error: 'Ask Vox took longer than 9 seconds and stopped to stay fast. Please try again.' });
      return;
    }
    if (
      status === 401 ||
      status === 403 ||
      /api key not valid|api_key_invalid|unauthenticated|access_token_type_unsupported|permission_denied/i.test(
        combined
      )
    ) {
      res.status(503).json({
        error:
          'Ask Vox API key was rejected. Check Settings > Secrets (or Render → Environment) and confirm the variable is spelled exactly GEMINI_API_KEY with a valid key from aistudio.google.com.',
      });
      return;
    }
    if (status === 429 || /rate limit|quota|resource_exhausted/i.test(combined)) {
      res.status(429).json({
        error: 'Ask Vox hit a temporary rate limit. Please wait a few seconds and retry.',
      });
      return;
    }
    res.status(502).json({ error: 'Could not generate a response right now. Please retry.' });
  }
});

// ------------------------------------------------------------
// HTTP + Authenticated WebSocket Server for Calls, Typing & Live Rooms
// ------------------------------------------------------------
const server = http.createServer(app);
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 256 * 1024, // 256 KB frame limit for modern WebRTC SDP + ICE
});

server.on('upgrade', (req, socket, head) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws') {
      return; // ignore non-/ws upgrades cleanly
    }

    // Verify Origin when present
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    if (req.headers.origin && !isAllowedOrigin(req.headers.origin, host)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    // Authenticate via signed session cookie OR single-use WS ticket
    const cookies = parseCookies(req.headers.cookie);
    const wsCtx = resolveSessionFromToken(cookies[SESSION_COOKIE] || null);
    let user = wsCtx && !wsCtx.session?.locked ? wsCtx.user : null;
    if (!user) {
      const ticket = reqUrl.searchParams.get('ticket') || '';
      const ticketUid = ticket ? consumeWsTicket(ticket) : null;
      if (ticketUid) {
        user = db.accounts.find((a) => a.uid === ticketUid && a.status !== 'suspended') || null;
      }
    }

    if (!user) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, user);
    });
  } catch {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
  }
});

interface ClientMeta {
  room: string;
  userId: string;
  userName: string;
}
const clients = new Map<WebSocket, ClientMeta>();
const userSockets = new Map<string, Set<WebSocket>>();

function broadcastRoomPresence(room: string) {
  const members: Array<{ userId: string; userName: string }> = [];
  const seen = new Set<string>();
  for (const meta of clients.values()) {
    if (meta.room === room && !seen.has(meta.userId)) {
      seen.add(meta.userId);
      members.push({ userId: meta.userId, userName: meta.userName });
    }
  }
  const presenceLegacy = JSON.stringify({ type: 'presence', room, count: members.length });
  const payload = JSON.stringify({ type: 'room:presence', room, members, count: members.length });
  for (const [sock, meta] of clients.entries()) {
    if (meta.room === room && sock.readyState === WebSocket.OPEN) {
      sock.send(payload);
      sock.send(presenceLegacy);
    }
  }
}

function registerUserSocket(userId: string, ws: WebSocket) {
  const set = userSockets.get(userId) || new Set<WebSocket>();
  set.add(ws);
  userSockets.set(userId, set);
}

function unregisterUserSocket(userId: string, ws: WebSocket) {
  const set = userSockets.get(userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) userSockets.delete(userId);
}

function sendToUser(targetUserId: string, payload: Record<string, any>) {
  const set = userSockets.get(targetUserId);
  if (!set) return false;
  const encoded = JSON.stringify(payload);
  let sent = false;
  for (const sock of set) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(encoded);
      sent = true;
    }
  }
  return sent;
}

// Heartbeat sweep to clean up stale WebSocket connections
const wsHeartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    const ext = ws as WebSocket & { isAlive?: boolean };
    if (ext.isAlive === false) {
      ws.terminate();
      continue;
    }
    ext.isAlive = false;
    ws.ping();
  }
}, 30_000);
if (typeof wsHeartbeat.unref === 'function') wsHeartbeat.unref();

wss.on('connection', (ws: WebSocket & { isAlive?: boolean }, _req: http.IncomingMessage, authUser: StoredAccount) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  // Identity is strictly derived from authenticated session — NEVER from client payloads.
  const boundUserId = authUser.uid;
  registerUserSocket(boundUserId, ws);

  // Per-socket simple message rate guard (max 30 messages / 5s)
  let msgCount = 0;
  let windowStart = Date.now();

  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - windowStart > 5_000) {
      windowStart = now;
      msgCount = 0;
    }
    msgCount += 1;
    if (msgCount > 30) {
      return;
    }

    try {
      const msg = JSON.parse(String(raw));
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'call:register') {
        // Already authenticated & registered as boundUserId
        ws.send(JSON.stringify({ type: 'call:registered', userId: boundUserId }));
        return;
      }

      if (msg.type === 'chat:typing' && typeof msg.conversationId === 'string') {
        const sender = db.accounts.find((a) => a.uid === boundUserId);
        if (!sender) return;
        const conv = db.conversations.find((c) => c.id === msg.conversationId);
        if (!conv || !(conv.memberIds || []).includes(boundUserId)) return;
        (conv.memberIds || [])
          .filter((id: string) => id !== boundUserId)
          .forEach((uid: string) => {
            if (canViewerSeePrivacy(sender, uid, 'showTypingIndicator')) {
              sendToUser(uid, {
                type: 'chat:typing',
                conversationId: conv.id,
                fromUserId: boundUserId,
                fromName: sender.displayName,
                isTyping: Boolean(msg.isTyping),
              });
            }
          });
        return;
      }

      if (
        (msg.type === 'call:offer' ||
          msg.type === 'call:answer' ||
          msg.type === 'call:ice' ||
          msg.type === 'call:reject' ||
          msg.type === 'call:end') &&
        typeof msg.toUserId === 'string'
      ) {
        const targetId = msg.toUserId.slice(0, 128);
        if (targetId === boundUserId) return;
        const caller = db.accounts.find((a) => a.uid === boundUserId);
        if (!caller) return;
        // Block calls if either user blocked the other
        const callee = db.accounts.find((a) => a.uid === targetId);
        if (callee && ((callee.blockedIds || []).includes(boundUserId) || (caller.blockedIds || []).includes(targetId))) {
          sendToUser(boundUserId, { type: 'call:unavailable', toUserId: targetId });
          return;
        }
        const safeSignal: Record<string, any> = {
          type: msg.type,
          toUserId: targetId,
          fromUserId: boundUserId,
          fromName: caller.displayName,
          fromPhotoUrl: caller.photoUrl || '',
        };
        if (msg.mode === 'video' || msg.mode === 'voice') safeSignal.mode = msg.mode;
        if (msg.reason === 'busy' || msg.reason === 'declined') safeSignal.reason = msg.reason;
        if (msg.offer && typeof msg.offer === 'object') safeSignal.offer = msg.offer;
        if (msg.answer && typeof msg.answer === 'object') safeSignal.answer = msg.answer;
        if (msg.candidate && typeof msg.candidate === 'object') safeSignal.candidate = msg.candidate;

        const delivered = sendToUser(targetId, safeSignal);
        if (msg.type === 'call:offer' && !delivered) {
          sendToUser(boundUserId, { type: 'call:unavailable', toUserId: targetId });
        }
        return;
      }

      // Support both 'room:join' and LivePage's 'join'
      const joinRoomId =
        msg.type === 'room:join' && typeof msg.room === 'string'
          ? msg.room
          : msg.type === 'join' && typeof msg.roomId === 'string'
          ? msg.roomId
          : null;
      if (joinRoomId) {
        const room = joinRoomId.slice(0, 128);
        const prev = clients.get(ws);
        clients.set(ws, {
          room,
          userId: boundUserId,
          userName: authUser.displayName,
        });
        if (prev && prev.room !== room) broadcastRoomPresence(prev.room);
        broadcastRoomPresence(room);
        return;
      }

      const sender = clients.get(ws);
      if (!sender) return;

      if (msg.type === 'chat' && typeof msg.text === 'string') {
        const text = msg.text.trim().slice(0, 400);
        if (!text) return;
        const outbound = JSON.stringify({
          type: 'chat',
          room: sender.room,
          userId: sender.userId,
          userName: sender.userName,
          text,
          ts: new Date().toISOString(),
        });
        for (const [sock, meta] of clients.entries()) {
          if (meta.room === sender.room && sock.readyState === WebSocket.OPEN) sock.send(outbound);
        }
        return;
      }

      if (msg.type === 'live:signal' && typeof msg.toUserId === 'string') {
        const targetId = msg.toUserId.slice(0, 128);
        if (targetId === sender.userId) return;
        const payload = JSON.stringify({
          type: 'live:signal',
          room: sender.room,
          fromUserId: sender.userId,
          fromName: sender.userName,
          toUserId: targetId,
          signalType: typeof msg.signalType === 'string' ? msg.signalType.slice(0, 24) : 'offer',
          offer: msg.offer && typeof msg.offer === 'object' ? msg.offer : undefined,
          answer: msg.answer && typeof msg.answer === 'object' ? msg.answer : undefined,
          candidate: msg.candidate && typeof msg.candidate === 'object' ? msg.candidate : undefined,
        });
        for (const [sock, meta] of clients.entries()) {
          if (meta.room === sender.room && meta.userId === targetId && sock.readyState === WebSocket.OPEN) {
            sock.send(payload);
          }
        }
        return;
      }

      if (msg.type === 'live:state') {
        const outbound = JSON.stringify({
          type: 'live:state',
          room: sender.room,
          userId: sender.userId,
          userName: sender.userName,
          micOn: typeof msg.micOn === 'boolean' ? msg.micOn : undefined,
          camOn: typeof msg.camOn === 'boolean' ? msg.camOn : undefined,
          role: msg.role === 'host' || msg.role === 'participant' || msg.role === 'viewer' ? msg.role : undefined,
        });
        for (const [sock, meta] of clients.entries()) {
          if (meta.room === sender.room && sock.readyState === WebSocket.OPEN) sock.send(outbound);
        }
        return;
      }

      if (msg.type === 'room:event' && typeof msg.eventName === 'string') {
        const outbound = JSON.stringify({
          type: 'room:event',
          room: sender.room,
          eventId: typeof msg.eventId === 'string' ? msg.eventId.slice(0, 64) : crypto.randomUUID(),
          eventName: msg.eventName.slice(0, 40),
          senderId: sender.userId,
          senderName: sender.userName,
          payload: typeof msg.payload === 'string' ? msg.payload.slice(0, 500) : '',
          timestamp: new Date().toISOString(),
        });
        for (const [sock, meta] of clients.entries()) {
          if (meta.room === sender.room && sock.readyState === WebSocket.OPEN) sock.send(outbound);
        }
      }
    } catch {
      // Ignore malformed frames
    }
  });

  ws.on('close', () => {
    unregisterUserSocket(boundUserId, ws);
    const meta = clients.get(ws);
    clients.delete(ws);
    if (meta) broadcastRoomPresence(meta.room);
  });
});

async function start() {
  // Initialize permanent storage (PostgreSQL when DATABASE_URL is configured, else local JSON)
  const storageInit = await initStorage(DB_FILE, UPLOADS_DIR);
  if (storageInit.mode === 'postgres' && storageInit.initialState) {
    db = {
      ...createEmptyDB(),
      ...storageInit.initialState,
      settings: { ...DEFAULT_SETTINGS, ...(storageInit.initialState.settings || {}) },
    };
    migrateDB();
  }

  // Idempotently seed 20 realistic community accounts with posts, reels, and active stories (never overwrites existing users or roles)
  try {
    const seeded = seedCommunityData(db, hashPassword, hashSecretValue);
    if (
      seeded.accountsAdded > 0 ||
      seeded.postsAdded > 0 ||
      seeded.reelsAdded > 0 ||
      seeded.storiesAdded > 0 ||
      seeded.followsAdded > 0
    ) {
      saveDB();
      await flushStorage().catch(() => {});
      logEvent('info', 'community_seed_complete', seeded);
    }
  } catch (seedErr) {
    logEvent('warn', 'community_seed_skipped', { reason: (seedErr as Error)?.message });
  }

  // Always return JSON 404 for unknown API routes (never fall through to SPA index.html)
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe JSON error handler for Express middleware errors (e.g. malformed JSON body)
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    if (err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (err.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    const status = Number(err.status || err.statusCode || 500);
    if (status >= 400 && status < 500) {
      if (res.headersSent) return next(err);
      res.status(status).json({ error: status === 404 ? 'Resource not found.' : 'Request could not be processed.' });
      return;
    }
    logEvent('error', 'unhandled_request_error', { path: req.path, method: req.method, status });
    if (res.headersSent) return next(err);
    res.status(status).json({ error: 'An unexpected server error occurred.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed) return next();
        const patched = transformed.code
          .replace(
            /async connect\(\{ onMessage, onDisconnection \}\)\s*\{/,
            'async connect() { return;'
          )
          .replace(
            /async connect\(handlers\)\s*\{/,
            'async connect() { return;'
          )
          .replace(
            /ws\.send\(JSON\.stringify\(data\)\);/,
            'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));'
          )
          .replace(
            /wsTransport\.send\(data\);/,
            'wsTransport?.send?.(data);'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('.webmanifest')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/api/') ||
        /\.(js|mjs|css|map|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(req.path)
      ) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).send('Not found');
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    const envStatus = getRuntimeEnvStatus();
    logEvent('info', 'server_started', {
      port: PORT,
      env: isProd ? 'production' : 'development',
      emailProvider: envStatus.emailProvider,
      smsConfigured: envStatus.smsConfigured,
      aiConfigured: envStatus.aiConfigured,
      allowedOriginsCount: envStatus.allowedOriginsCount,
    });
    if (envStatus.emailFromFellBackToDefault) {
      logEvent('warn', 'invalid_email_from_fallback', {
        message: 'EMAIL_FROM was not a valid email address; using onboarding@resend.dev for Resend.',
      });
    }
  });

  // Graceful shutdown for Cloud Run / Render SIGTERM / SIGINT
  const shutdown = (signal: string) => {
    logEvent('info', 'server_shutting_down', { signal });
    clearInterval(wsHeartbeat);
    try {
      saveDB();
    } catch {
      // ignore flush error during shutdown
    }
    for (const client of wss.clients) {
      try {
        client.close(1001, 'Server shutting down');
      } catch {
        // ignore
      }
    }
    wss.close();
    void closeStorage().finally(() => {
      server.close(() => {
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(1), 8_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  logEvent('error', 'server_start_failed', { reason: (err as Error)?.message });
  process.exit(1);
});
