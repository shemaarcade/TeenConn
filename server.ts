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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.resolve(DATA_DIR, 'teenconn-db.json');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const SECRET_FILE = path.resolve(DATA_DIR, '.session-secret');
function loadOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf-8').trim();
      if (existing.length >= 32) return existing;
    }
  } catch {
    // ignore
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
  } catch {
    // ignore
  }
  return generated;
}
const SESSION_SECRET = loadOrCreateSessionSecret();
const SESSION_COOKIE = 'tc_session';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// ------------------------------------------------------------
// Persistent Store (Atomic JSON DB)
// ------------------------------------------------------------
interface StoredAccount {
  uid: string;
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
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
}

// ------------------------------------------------------------
// Crypto & Session Helpers
// ------------------------------------------------------------
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signToken(uid: string): string {
  const exp = Date.now() + 14 * 24 * 3600 * 1000;
  const payload = Buffer.from(JSON.stringify({ uid, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): string | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    if (!decoded.uid || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) return null;
    return decoded.uid;
  } catch {
    return null;
  }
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

function setSessionCookie(res: Response, token: string, req?: Request) {
  const isSecure = !req || req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = isSecure
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${attrs}; Max-Age=${14 * 24 * 3600}`);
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
    pub.email = acc.email || '';
    pub.phone = acc.phone || '';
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
    pub.cookieConsent = acc.cookieConsent;
  }
  return pub;
}

function getSessionUser(req: Request): StoredAccount | null {
  let token: string | null = null;
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[SESSION_COOKIE] || null;
  }
  if (!token) return null;
  const uid = verifyToken(token);
  if (!uid) return null;
  return db.accounts.find((a) => a.uid === uid) || null;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = getSessionUser(req);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  user.lastActiveAt = new Date().toISOString();
  (req as any).user = user;
  next();
}

function isAdminUser(u: StoredAccount): boolean {
  return ['super_admin', 'admin', 'moderator', 'support'].includes(u.role);
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = getSessionUser(req);
  if (!user || !isAdminUser(user)) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  (req as any).user = user;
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

// ------------------------------------------------------------
// Express App
// ------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req: Request, res: Response, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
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

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY), service: 'teenConn' });
});

// ------------------------------------------------------------
// Auth Routes (Username / Nickname / DOB / Email OR Phone / Password)
// ------------------------------------------------------------
const signupSchema = z.object({
  username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/),
  displayName: z.string().min(1).max(60),
  contact: z.string().min(5).max(150).optional(), // email or phone
  email: z.string().min(5).max(150).optional(),
  phone: z.string().min(7).max(40).optional(),
  birthDate: z.string().min(8).max(20),
  password: z.string().min(6).max(128),
  gender: z.string().max(30).optional(),
  bio: z.string().max(300).optional(),
  broadLocation: z.string().max(60).optional(),
  photoUrl: z.string().max(600).optional(),
});

app.post('/api/auth/signup', (req: Request, res: Response) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please fill in all fields accurately (username letters/numbers/underscore, password 6+ chars).' });
    return;
  }

  const username = parsed.data.username.toLowerCase();
  const rawContact = (parsed.data.contact || parsed.data.email || parsed.data.phone || '').trim();
  if (!rawContact) {
    res.status(400).json({ error: 'Enter a valid email address or phone number.' });
    return;
  }
  const isEmail = rawContact.includes('@');
  const email = isEmail ? rawContact.toLowerCase() : parsed.data.email?.trim().toLowerCase() || undefined;
  const phone = !isEmail
    ? rawContact.replace(/[^\d+]/g, '')
    : parsed.data.phone
    ? parsed.data.phone.replace(/[^\d+]/g, '')
    : undefined;

  if (!email && (!phone || phone.length < 7)) {
    res.status(400).json({ error: 'Enter a valid email address or phone number.' });
    return;
  }

  // Age check (>= 13 years old for teenConn safety)
  const dob = new Date(parsed.data.birthDate);
  if (Number.isNaN(dob.getTime())) {
    res.status(400).json({ error: 'Please enter a valid date of birth.' });
    return;
  }
  const ageMs = Date.now() - dob.getTime();
  const ageYears = ageMs / (365.25 * 24 * 3600 * 1000);
  if (ageYears < 13) {
    res.status(403).json({ error: 'You must be at least 13 years old to create a teenConn account.' });
    return;
  }

  if (db.accounts.some((a) => a.username === username)) {
    res.status(409).json({ error: 'That username is already taken. Try another one.' });
    return;
  }
  if (email && db.accounts.some((a) => a.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  if (phone && db.accounts.some((a) => a.phone === phone)) {
    res.status(409).json({ error: 'An account with this phone number already exists.' });
    return;
  }

  const isFirstOrOwner =
    db.accounts.length === 0 || (email && email === 'mireilleineza0@gmail.com');

  const now = new Date().toISOString();
  const account: StoredAccount = {
    uid: `u_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    username,
    displayName: parsed.data.displayName.trim(),
    email,
    phone,
    birthDate: parsed.data.birthDate,
    gender: parsed.data.gender?.trim() || '',
    bio: parsed.data.bio?.trim() || '',
    broadLocation: parsed.data.broadLocation?.trim() || '',
    photoUrl: parsed.data.photoUrl?.trim() || '',
    coverUrl: '',
    isPrivate: false,
    isVerified: Boolean(isFirstOrOwner),
    role: isFirstOrOwner ? 'super_admin' : 'member',
    status: 'active',
    interests: [],
    contactsSynced: false,
    passwordHash: hashPassword(parsed.data.password),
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
  saveDB();

  const token = signToken(account.uid);
  setSessionCookie(res, token, req);
  res.status(201).json({ token, user: sanitizeAccount(account, true) });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const identifier = String(req.body?.identifier || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!identifier || !password) {
    res.status(400).json({ error: 'Enter your username, email, or phone and password.' });
    return;
  }

  const cleanPhone = identifier.replace(/[^\d+]/g, '');
  const account = db.accounts.find(
    (a) =>
      a.username === identifier ||
      (a.email && a.email === identifier) ||
      (cleanPhone.length >= 7 && a.phone === cleanPhone)
  );

  if (!account || !verifyPassword(password, account.passwordHash)) {
    res.status(401).json({ error: 'Invalid credentials. Please check and try again.' });
    return;
  }
  if (account.status === 'suspended') {
    res.status(403).json({ error: 'This account is suspended. Contact teenConn support.' });
    return;
  }

  const token = signToken(account.uid);
  if (account.deactivated) {
    account.deactivated = false;
    saveDB();
  }
  setSessionCookie(res, token, req);
  res.json({ token, user: sanitizeAccount(account, true) });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const identifier = String(req.body?.identifier || '').trim();
  if (!identifier) {
    res.status(400).json({ error: 'Enter your username, email, or phone number.' });
    return;
  }
  res.json({
    ok: true,
    message:
      'If an account matches those details, a password recovery instruction has been recorded. Contact your teenConn admin if you need immediate access.',
  });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const user = getSessionUser(req);
  if (!user) {
    res.json({ user: null });
    return;
  }
  // Return fresh Bearer token so clients always have an active in-memory token too
  const token = signToken(user.uid);
  res.json({ user: sanitizeAccount(user, true), token });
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
  if (typeof b.email === 'string') user.email = b.email.trim().toLowerCase().slice(0, 150);
  if (typeof b.phone === 'string') user.phone = b.phone.replace(/[^\d+]/g, '').slice(0, 40);
  if (typeof b.birthDate === 'string' && b.birthDate.length >= 8) user.birthDate = b.birthDate.slice(0, 20);
  if (typeof broadLocation === 'string') user.broadLocation = broadLocation.trim().slice(0, 60);
  if (typeof isPrivate === 'boolean') user.isPrivate = isPrivate;
  if (Array.isArray(interests)) user.interests = interests.slice(0, 16).map((x) => String(x));
  if (Array.isArray(b.watchPreferences)) user.watchPreferences = b.watchPreferences.slice(0, 16).map((x: any) => String(x));
  if (typeof b.heardFrom === 'string') user.heardFrom = b.heardFrom.slice(0, 80);
  if (typeof b.accountType === 'string') user.accountType = b.accountType.slice(0, 40);
  if (typeof b.onboardingDone === 'boolean') user.onboardingDone = b.onboardingDone;
  if (typeof photoUrl === 'string') user.photoUrl = photoUrl.slice(0, 600);
  if (typeof contactsSynced === 'boolean') user.contactsSynced = contactsSynced;
  if (Array.isArray(b.blockedIds)) user.blockedIds = b.blockedIds.slice(0, 200).map(String);
  if (Array.isArray(b.restrictedIds)) user.restrictedIds = b.restrictedIds.slice(0, 200).map(String);
  if (Array.isArray(b.hiddenWords)) user.hiddenWords = b.hiddenWords.slice(0, 100).map((w: any) => String(w).trim().toLowerCase()).filter(Boolean);
  if (['everyone', 'following', 'none'].includes(b.allowMentions)) user.allowMentions = b.allowMentions;
  if (typeof b.allowMessageRequests === 'boolean') user.allowMessageRequests = b.allowMessageRequests;
  if (['everyone', 'friends', 'nobody'].includes(b.showActiveStatus)) user.showActiveStatus = b.showActiveStatus;
  if (['everyone', 'friends', 'nobody'].includes(b.showReadReceipts)) user.showReadReceipts = b.showReadReceipts;
  if (['everyone', 'friends', 'nobody'].includes(b.showTypingIndicator)) user.showTypingIndicator = b.showTypingIndicator;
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
  user.updatedAt = new Date().toISOString();
  saveDB();
  res.json({ ok: true });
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
  'text/plain': '.txt',
  'application/json': '.json',
};

const uploadSchema = z.object({
  mimeType: z.string().min(3).max(80),
  dataBase64: z.string().min(10).max(13_000_000),
});

app.post('/api/upload', (req: Request, res: Response) => {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid upload payload.' });
    return;
  }
  const baseMime = parsed.data.mimeType.toLowerCase().split(';')[0].trim();
  const ext = ALLOWED_MIME_EXT[baseMime];
  if (!ext) {
    res.status(415).json({ error: 'Unsupported file format.' });
    return;
  }
  try {
    const cleanBase64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 9 * 1024 * 1024) {
      res.status(413).json({ error: 'File must be smaller than 9 MB.' });
      return;
    }
    const fileName = `${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, fileName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);
    res.json({ url: `/uploads/${fileName}`, mimeType: parsed.data.mimeType, size: buffer.length });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Failed to save media.' });
  }
});

app.use('/uploads', express.static(UPLOADS_DIR, { dotfiles: 'deny', index: false, fallthrough: false }));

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
  db.settings = {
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
    ...(Array.isArray(b.hiddenModules) ? { hiddenModules: b.hiddenModules } : {}),
    ...(b.moduleLabels && typeof b.moduleLabels === 'object' ? { moduleLabels: b.moduleLabels } : {}),
    ...(b.vibeRules && typeof b.vibeRules === 'object' ? { vibeRules: b.vibeRules } : {}),
    updatedAt: new Date().toISOString(),
  };
  pushAudit(user, 'Updated platform settings', 'platformSettings', 'global', `Color=${db.settings.primaryColor}`);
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
  addVibe(me.uid, 'social', 2);
  saveDB();
  res.status(201).json({ post: repost, repostsCount: orig.repostsCount });
});

// ------------------------------------------------------------
// Stories (8s auto-advance + Viewers Tracking + Story Comments!)
// ------------------------------------------------------------
app.get('/api/stories', requireAuth, (req: Request, res: Response) => {
  const me = (req as any).user as StoredAccount;
  const includeEnded = req.query.includeEnded === '1';
  const authorFilter = typeof req.query.authorId === 'string' ? req.query.authorId : '';
  const now = Date.now();
  const list = db.stories.filter((s) => {
    if (s.status === 'removed') return false;
    if (authorFilter && s.authorId !== authorFilter) return false;
    if (includeEnded) return new Date(s.expiresAt).getTime() <= now || s.status === 'archived';
    return s.status === 'active' && new Date(s.expiresAt).getTime() > now;
  });
  const safe = list.map((s) => {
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
    };
  });
  res.json({ stories: safe });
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
    expiresAt: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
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

app.get('/api/live-sessions', requireAuth, (_req, res) => {
  res.json({ sessions: db.liveSessions.filter((s) => s.status !== 'ended') });
});
app.post('/api/live-sessions', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const session = {
    id: `lv_${crypto.randomUUID()}`,
    hostId: me.uid,
    hostName: me.displayName,
    hostUsername: me.username,
    title: String(req.body?.title || 'Live Room').slice(0, 120),
    description: String(req.body?.description || '').slice(0, 400),
    sessionType: req.body?.sessionType || 'listening',
    status: 'live',
    participantsCount: 1,
    createdAt: new Date().toISOString(),
  };
  db.liveSessions.unshift(session);
  addVibe(me.uid, 'live', db.settings?.vibeRules?.live ?? 5);
  saveDB();
  res.status(201).json({ session });
});
app.patch('/api/live-sessions/:id', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const s = db.liveSessions.find((x) => x.id === req.params.id);
  if (!s) return void res.status(404).json({ error: 'Not found.' });
  if (s.hostId !== me.uid && !isAdminUser(me)) return void res.status(403).json({ error: 'Not allowed.' });
  if (req.body?.status) s.status = req.body.status;
  saveDB();
  res.json({ session: s });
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

app.patch('/api/conversations/:id/theme', requireAuth, (req, res) => {
  const me = (req as any).user as StoredAccount;
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv || !(conv.memberIds || []).includes(me.uid)) return void res.status(403).json({ error: 'Not a member.' });
  const { bgTheme, bgImageUrl } = req.body || {};
  conv.bgThemes = conv.bgThemes || {};
  conv.bgThemes[me.uid] = {
    theme: typeof bgTheme === 'string' ? bgTheme.slice(0, 60) : 'default',
    imageUrl: typeof bgImageUrl === 'string' ? bgImageUrl.slice(0, 600) : '',
  };
  saveDB();
  res.json({ ok: true, chatTheme: conv.bgThemes[me.uid] });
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

app.get('/api/communities', requireAuth, (_req, res) => res.json({ communities: db.communities }));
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

  // Cooldown anti-spam (max 1 reward every 15 seconds)
  if (now - lastMs < 15_000) {
    me.gameStats = stats;
    saveDB();
    return void res.json({ awarded: 0, vibeScore: me.vibeScore || 0, gameStats: stats, cooldown: true });
  }

  stats.gamesPlayed += 1;
  stats.gameVibeEarned += pts;
  me.gameStats = stats;
  me.lastGameRewardAt = new Date().toISOString();
  if (pts > 0) addVibe(me.uid, 'creativity', pts);
  saveDB();

  res.json({ awarded: pts, vibeScore: me.vibeScore || 0, gameStats: stats });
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

app.patch('/api/admin/users/:uid', requireAdmin, (req, res) => {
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
    pushAudit(admin, `Assigned role ${target.role}`, 'admin_role', target.uid, `@${target.username}`);
  }
  saveDB();
  res.json({ user: sanitizeAccount(target) });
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
    const resp = await fetch(endpoint, { headers: { 'User-Agent': 'teenConn-app/1.0' } });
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

app.post('/api/ask-vox', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'Ask Vox is not configured yet. Please check your API key in Settings > Secrets.' });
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
      ? 'Focus on clear step-by-step educational explanation.'
      : mode === 'caption'
      ? 'Offer 3-4 original, natural social caption options.'
      : mode === 'creative'
      ? 'Brainstorm fresh, doable creative project or video ideas.'
      : mode === 'translate'
      ? 'Provide an accurate, natural translation with brief tone note.'
      : 'Keep responses concise, quick to read, and helpful.';

  const contextLines = history.slice(-6).map((m) => `${m.role === 'user' ? 'User' : 'Ask Vox'}: ${m.text}`);
  const inputPrompt = [...(contextLines.length ? ['Previous conversation:', ...contextLines, ''] : []), `User: ${message}`].join('\n');

  try {
    const [interaction, images] = await Promise.all([
      ai.interactions.create({
        model: 'gemini-helium',
        input: inputPrompt,
        system_instruction: `${ASK_VOX_INSTRUCTION} ${modeHint}`,
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'minimal' },
        store: false,
      }),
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

    res.json({ reply, sources, images, model: 'Ask Vox AI', threadId: savedThreadId });
  } catch (err: unknown) {
    console.error('Ask Vox API error:', err);
    res.status(502).json({ error: 'Could not generate a response right now. Please retry.' });
  }
});

// ------------------------------------------------------------
// HTTP + WebSocket Server for Live Experiences
// ------------------------------------------------------------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientMeta {
  room: string;
  userId: string;
  userName: string;
}
const clients = new Map<WebSocket, ClientMeta>();

function broadcastRoomPresence(room: string) {
  const members: Array<{ userId: string; userName: string }> = [];
  const seen = new Set<string>();
  for (const meta of clients.values()) {
    if (meta.room === room && !seen.has(meta.userId)) {
      seen.add(meta.userId);
      members.push({ userId: meta.userId, userName: meta.userName });
    }
  }
  const payload = JSON.stringify({ type: 'room:presence', room, members, count: members.length });
  for (const [sock, meta] of clients.entries()) {
    if (meta.room === room && sock.readyState === WebSocket.OPEN) sock.send(payload);
  }
}

const userSockets = new Map<string, Set<WebSocket>>();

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

wss.on('connection', (ws) => {
  let boundUserId: string | null = null;
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'call:register' && typeof msg.userId === 'string') {
        const uid = msg.userId.slice(0, 128);
        if (boundUserId && boundUserId !== uid) unregisterUserSocket(boundUserId, ws);
        boundUserId = uid;
        registerUserSocket(uid, ws);
        return;
      }
      if (msg.type === 'chat:typing' && typeof msg.conversationId === 'string' && boundUserId) {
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
        typeof msg.toUserId === 'string' &&
        boundUserId
      ) {
        const delivered = sendToUser(msg.toUserId.slice(0, 128), {
          ...msg,
          fromUserId: boundUserId,
          fromName: String(msg.fromName || 'Member').slice(0, 60),
          fromPhotoUrl: typeof msg.fromPhotoUrl === 'string' ? msg.fromPhotoUrl.slice(0, 400) : '',
        });
        if (msg.type === 'call:offer' && !delivered) {
          sendToUser(boundUserId, { type: 'call:unavailable', toUserId: msg.toUserId });
        }
        return;
      }
      if (msg.type === 'room:join' && typeof msg.room === 'string' && typeof msg.userId === 'string') {
        const room = msg.room.slice(0, 128);
        const uid = String(msg.userId).slice(0, 128);
        boundUserId = uid;
        registerUserSocket(uid, ws);
        const prev = clients.get(ws);
        clients.set(ws, {
          room,
          userId: uid,
          userName: String(msg.userName || 'Member').slice(0, 60),
        });
        if (prev && prev.room !== room) broadcastRoomPresence(prev.room);
        broadcastRoomPresence(room);
        return;
      }
      const sender = clients.get(ws);
      if (!sender) return;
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
    if (boundUserId) unregisterUserSocket(boundUserId, ws);
    const meta = clients.get(ws);
    clients.delete(ws);
    if (meta) broadcastRoomPresence(meta.room);
  });
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 still injects /@vite/client even with hmr:false/ws:false and tries
    // to connect a dead vite-hmr WebSocket on port 24678. Neutralize only its
    // HMR socket connect() call so exports (updateStyle, createHotContext, etc.)
    // stay intact and our app's /ws server remains completely unaffected.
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
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`teenConn server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start teenConn server:', err);
  process.exit(1);
});
