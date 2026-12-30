import crypto from 'crypto';
import net from 'net';
import tls from 'tls';
import { Resend } from 'resend';
import type { Request, Response, NextFunction } from 'express';

// ------------------------------------------------------------
// Structured Logging (never logs secrets, passwords, OTPs, cookies, or tokens)
// ------------------------------------------------------------
export function logEvent(level: 'info' | 'warn' | 'error', event: string, meta: Record<string, unknown> = {}) {
  const safeMeta: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    const isSafeHttpStatus = k === 'statusCode' || k === 'httpStatus' || k === 'status';
    if (!isSafeHttpStatus && /pass|secret|token|cookie|otp|code|auth|key|hash/i.test(k)) {
      safeMeta[k] = '[REDACTED]';
    } else {
      safeMeta[k] = v;
    }
  }
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...safeMeta,
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

// ------------------------------------------------------------
// Contact Masking & Normalization
// ------------------------------------------------------------
export function maskContact(channel: 'email' | 'phone', raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (channel === 'email') {
    const [local, domain] = trimmed.split('@');
    if (!local || !domain) return '***';
    const vis = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
    return `${vis}${'*'.repeat(Math.max(2, Math.min(6, local.length - vis.length)))}@${domain}`;
  }
  const digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.length <= 4) return '****';
  return `${digits.slice(0, Math.min(3, digits.length - 4))}${'*'.repeat(Math.max(3, digits.length - 6))}${digits.slice(-3)}`;
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashSecretValue(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(value, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecretValue(value: string, stored: string): boolean {
  const [salt, keyHex] = String(stored || '').split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(value, salt, 32);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ------------------------------------------------------------
// Real Email / SMS OTP Delivery Adapters (zero extra dependencies)
// ------------------------------------------------------------
export interface OtpDeliveryResult {
  delivered: boolean;
  provider: 'resend' | 'smtp' | 'twilio' | 'none';
  messageId?: string;
  error?: string;
  statusCode?: number;
}

export const OTP_TTL_MS = 5 * 60_000; // 5 minutes
export const OTP_TTL_SEC = 300;
export const DEFAULT_RESEND_FROM = 'onboarding@resend.dev';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getResendFromAddress(): string {
  const configured = (process.env.EMAIL_FROM || '').replace(/[\r\n]+/g, '').trim();
  if (!configured) return DEFAULT_RESEND_FROM;
  // Accept either "Name <user@domain.com>" or "user@domain.com"
  const addrMatch = configured.match(/<([^<>]+)>/);
  const emailPart = (addrMatch ? addrMatch[1] : configured).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailPart)) {
    return DEFAULT_RESEND_FROM;
  }
  return configured;
}

export function isResendConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY || '').trim());
}

export function hasSmtpFallbackConfigured(): boolean {
  return Boolean((process.env.SMTP_HOST || '').trim() && (process.env.SMTP_FROM || '').trim());
}

export function getActiveEmailProvider(): 'resend' | 'smtp' | 'none' {
  if (isResendConfigured()) return 'resend';
  if (hasSmtpFallbackConfigured()) return 'smtp';
  return 'none';
}

export function hasEmailProvider(): boolean {
  return getActiveEmailProvider() !== 'none';
}

export function getRuntimeEnvStatus() {
  const emailProvider = getActiveEmailProvider();
  const rawEmailFrom = (process.env.EMAIL_FROM || '').trim();
  const effectiveEmailFrom = getResendFromAddress();
  return {
    emailProvider,
    emailConfigured: emailProvider !== 'none',
    resendConfigured: isResendConfigured(),
    smtpFallbackConfigured: !isResendConfigured() && hasSmtpFallbackConfigured(),
    emailFromEffective: emailProvider === 'resend' ? effectiveEmailFrom : undefined,
    emailFromFellBackToDefault: Boolean(rawEmailFrom) && effectiveEmailFrom === DEFAULT_RESEND_FROM && rawEmailFrom !== DEFAULT_RESEND_FROM,
    smsConfigured: hasSmsProvider(),
    aiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    adminBootstrapConfigured: Boolean((process.env.ADMIN_BOOTSTRAP_SECRET || '').trim()),
    allowedOriginsCount: parseAllowedOrigins().length,
  };
}

function buildOtpEmailContent(opts: {
  appName: string;
  purposeLabel: string;
  code: string;
  purpose: 'signup' | 'login' | 'reset' | 'change_contact';
}) {
  const heading =
    opts.purpose === 'signup'
      ? 'Verify your email address'
      : opts.purpose === 'reset'
      ? 'Reset your password'
      : opts.purpose === 'change_contact'
      ? 'Confirm your new email'
      : 'Confirm your sign-in';

  const safeApp = escapeHtml(opts.appName);
  const safeHeading = escapeHtml(heading);
  const safePurpose = escapeHtml(opts.purposeLabel);
  const safeCode = escapeHtml(opts.code);

  const text = [
    `${opts.appName} — ${heading}`,
    '',
    `Your 6-digit verification code to ${opts.purposeLabel} is:`,
    '',
    opts.code,
    '',
    'This code expires in 5 minutes and can only be used once.',
    'If you did not request this code, you can safely ignore this email.',
  ].join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#080a08;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:460px;margin:0 auto;background:#10130f;border:1px solid rgba(255,255,255,0.12);border-radius:20px;padding:28px;">
      <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#a3e635;margin-bottom:18px;">${safeApp}</div>
      <h1 style="margin:0 0 10px;font-size:20px;font-weight:700;color:#ffffff;">${safeHeading}</h1>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.55;color:#a1a1aa;">
        Use this 6-digit verification code to ${safePurpose}. For your security, it expires in <strong style="color:#ffffff;">5 minutes</strong> and can only be used once.
      </p>
      <div style="background:#080a08;border:1px solid rgba(163,230,53,0.45);border-radius:14px;padding:18px;text-align:center;margin-bottom:22px;">
        <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:800;letter-spacing:0.35em;color:#a3e635;">${safeCode}</span>
      </div>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">
        If you didn't request this code, no action is needed — never share this code with anyone.
      </p>
    </div>
  </body>
</html>`;

  const subject =
    opts.purpose === 'reset'
      ? `${opts.appName} password reset code`
      : opts.purpose === 'signup'
      ? `Verify your ${opts.appName} account`
      : `${opts.appName} verification code`;

  return { subject, text, html };
}

export function hasSmsProvider(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_FROM_NUMBER
  );
}

async function sendSmtpEmail(to: string, subject: string, textBody: string): Promise<void> {
  const host = process.env.SMTP_HOST || '';
  const port = Number(process.env.SMTP_PORT) || 465;
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  const from = process.env.SMTP_FROM || user;
  const useTls = process.env.SMTP_SECURE !== 'false' && port === 465;

  const sanitizeHeader = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const safeFrom = sanitizeHeader(from);
  const safeTo = sanitizeHeader(to);
  const safeSubject = sanitizeHeader(subject);
  const message = [
    `From: ${safeFrom}`,
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    textBody,
  ].join('\r\n');

  await new Promise<void>((resolve, reject) => {
    const socket = useTls
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });

    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error('SMTP connection timed out'));
    }, 10_000);

    let buffer = '';
    let step = 0;

    const cleanup = (err?: Error) => {
      clearTimeout(timeout);
      socket.removeAllListeners();
      if (!socket.destroyed) socket.end();
      if (err) reject(err);
      else resolve();
    };

    const writeLine = (line: string) => socket.write(`${line}\r\n`);

    const onResponse = (code: number, fullLine: string) => {
      if (code >= 400) {
        cleanup(new Error(`SMTP error ${code}: ${fullLine.slice(0, 120)}`));
        return;
      }
      if (step === 0) {
        step = 1;
        writeLine('EHLO teenconn.local');
      } else if (step === 1) {
        if (user && pass) {
          step = 2;
          writeLine('AUTH LOGIN');
        } else {
          step = 4;
          writeLine(`MAIL FROM:<${safeFrom.replace(/^.*<|>$/g, '')}>`);
        }
      } else if (step === 2) {
        step = 3;
        writeLine(Buffer.from(user).toString('base64'));
      } else if (step === 3) {
        step = 4;
        writeLine(Buffer.from(pass).toString('base64'));
      } else if (step === 4) {
        step = 5;
        writeLine(`MAIL FROM:<${safeFrom.replace(/^.*<|>$/g, '')}>`);
      } else if (step === 5) {
        step = 6;
        writeLine(`RCPT TO:<${safeTo}>`);
      } else if (step === 6) {
        step = 7;
        writeLine('DATA');
      } else if (step === 7) {
        step = 8;
        const stuffed = message.replace(/\r?\n\./g, '\r\n..');
        socket.write(`${stuffed}\r\n.\r\n`);
      } else if (step === 8) {
        step = 9;
        writeLine('QUIT');
        cleanup();
      }
    };

    socket.on('error', (err) => cleanup(err));
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        // Only act on final line of multi-line SMTP response (code followed by space)
        const m = line.match(/^(\d{3})\s/);
        if (m) {
          onResponse(Number(m[1]), line);
        }
      }
    });
  });
}

export async function deliverOtpCode(opts: {
  channel: 'email' | 'phone';
  destination: string;
  code: string;
  purpose: 'signup' | 'login' | 'reset' | 'change_contact';
  appName?: string;
}): Promise<OtpDeliveryResult> {
  const appName = opts.appName || 'teenConn';
  const purposeLabel =
    opts.purpose === 'signup'
      ? 'verify your new account'
      : opts.purpose === 'reset'
      ? 'reset your password'
      : opts.purpose === 'change_contact'
      ? 'confirm your new contact detail'
      : 'confirm your sign-in';

  const message = `${appName}: Your verification code to ${purposeLabel} is ${opts.code}. It expires in 5 minutes. Do not share this code with anyone.`;

  if (opts.channel === 'email') {
    const normalizedEmail = String(opts.destination || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return {
        delivered: false,
        provider: 'none',
        statusCode: 400,
        error: 'Please enter a valid email address.',
      };
    }

    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    if (resendKey) {
      try {
        const resend = new Resend(resendKey);
        const from = getResendFromAddress();
        const { subject, text, html } = buildOtpEmailContent({
          appName,
          purposeLabel,
          code: opts.code,
          purpose: opts.purpose,
        });
        const { data, error } = await resend.emails.send({
          from,
          to: [normalizedEmail],
          subject,
          text,
          html,
        });

        if (error) {
          const statusCode = Number((error as any)?.statusCode || 502);
          const errorName = String((error as any)?.name || 'ResendError');
          const rawMessage = String((error as any)?.message || '');
          const safeReason = rawMessage
            .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
            .replace(/\b\d{6}\b/g, '[redacted]')
            .slice(0, 180);
          logEvent('warn', 'otp_email_provider_error', {
            provider: 'resend',
            purpose: opts.purpose,
            masked: maskContact('email', normalizedEmail),
            statusCode,
            errorName,
            reason: safeReason || undefined,
            senderDomain: from.includes('@') ? from.split('@').pop()?.replace(/[>\s].*$/, '') : undefined,
          });
          const msgLower = rawMessage.toLowerCase();
          const friendlyError =
            statusCode === 401
              ? 'Email service rejected the API key. Check RESEND_API_KEY on the server.'
              : statusCode === 403 && (msgLower.includes('testing emails') || msgLower.includes('own email'))
              ? 'With onboarding@resend.dev, Resend only sends verification emails to your Resend account owner email. Verify a custom domain in Resend and update EMAIL_FROM to send to other users.'
              : statusCode === 403 && msgLower.includes('domain')
              ? 'Your EMAIL_FROM sender domain is not verified in Resend yet. Verify the domain in Resend or use onboarding@resend.dev for owner-only testing.'
              : statusCode === 403
              ? 'Email sender is restricted by Resend. Verify a sending domain in Resend and set EMAIL_FROM to send to other recipients.'
              : statusCode === 422
              ? 'Email provider rejected the sender or recipient address format. Check the email address and EMAIL_FROM.'
              : statusCode === 429
              ? 'Email rate limit reached. Please wait a moment and try again.'
              : 'Could not deliver the verification email right now. Please try again.';
          return {
            delivered: false,
            provider: 'resend',
            statusCode: statusCode === 429 ? 429 : 502,
            error: friendlyError,
          };
        }

        const messageId = data?.id || undefined;
        logEvent('info', 'otp_email_sent', {
          provider: 'resend',
          purpose: opts.purpose,
          masked: maskContact('email', opts.destination),
          messageId,
        });
        return { delivered: true, provider: 'resend', messageId };
      } catch (err) {
        logEvent('error', 'otp_email_failed', {
          provider: 'resend',
          purpose: opts.purpose,
          reason: (err as Error)?.message,
        });
        return {
          delivered: false,
          provider: 'resend',
          statusCode: 502,
          error: 'Email delivery failed due to a network or provider error.',
        };
      }
    }

    if ((process.env.SMTP_HOST || '').trim() && (process.env.SMTP_FROM || '').trim()) {
      try {
        await sendSmtpEmail(opts.destination, `${appName} verification code`, message);
        logEvent('info', 'otp_email_sent', {
          provider: 'smtp',
          purpose: opts.purpose,
          masked: maskContact('email', opts.destination),
        });
        return { delivered: true, provider: 'smtp' };
      } catch (err) {
        logEvent('error', 'otp_email_failed', { provider: 'smtp', reason: (err as Error)?.message });
        return { delivered: false, provider: 'smtp', statusCode: 502, error: 'SMTP delivery failed.' };
      }
    }

    logEvent('warn', 'otp_email_unconfigured', {
      purpose: opts.purpose,
      masked: maskContact('email', opts.destination),
    });
    return {
      delivered: false,
      provider: 'none',
      statusCode: 503,
      error: 'Email verification service is not configured yet. Please set RESEND_API_KEY in server secrets.',
    };
  }

  // Phone / SMS channel
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) {
    try {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const authToken = process.env.TWILIO_AUTH_TOKEN;
      const body = new URLSearchParams({
        From: process.env.TWILIO_FROM_NUMBER,
        To: opts.destination,
        Body: message,
      });
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        logEvent('warn', 'otp_sms_provider_error', { provider: 'twilio', status: resp.status });
        return { delivered: false, provider: 'twilio', statusCode: 502, error: 'Could not deliver SMS verification code.' };
      }
      const smsData: any = await resp.json().catch(() => ({}));
      logEvent('info', 'otp_sms_sent', {
        provider: 'twilio',
        purpose: opts.purpose,
        masked: maskContact('phone', opts.destination),
        messageId: smsData?.sid,
      });
      return { delivered: true, provider: 'twilio', messageId: smsData?.sid };
    } catch (err) {
      logEvent('error', 'otp_sms_failed', { provider: 'twilio', reason: (err as Error)?.message });
      return { delivered: false, provider: 'twilio', statusCode: 502, error: 'SMS delivery failed.' };
    }
  }

  logEvent('warn', 'otp_sms_unconfigured', {
    purpose: opts.purpose,
    masked: maskContact('phone', opts.destination),
  });
  return {
    delivered: false,
    provider: 'none',
    statusCode: 503,
    error: 'SMS verification is optional and not configured yet. Please verify using email or configure Twilio later.',
  };
}

// ------------------------------------------------------------
// In-Memory Sliding-Window Rate Limiter (single-instance safe; pair with Redis/Cloud Armor in multi-instance Cloud Run)
// ------------------------------------------------------------
interface RateBucket {
  count: number;
  resetAt: number;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket.remoteAddress || 'unknown').slice(0, 64);
}

export function createRateLimiter(opts: {
  windowMs: number;
  max: number;
  message?: string;
  keyPrefix: string;
}) {
  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup to keep memory bounded
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) buckets.delete(k);
    }
    if (buckets.size > 20_000) {
      buckets.clear();
    }
  }, Math.max(30_000, opts.windowMs));
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = `${opts.keyPrefix}:${getClientIp(req)}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + opts.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    res.setHeader('RateLimit-Limit', String(opts.max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, opts.max - bucket.count)));
    if (bucket.count > opts.max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfter)));
      res.status(429).json({
        error: opts.message || 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    next();
  };
}

// ------------------------------------------------------------
// CORS & Cookie-CSRF Origin Guard
// ------------------------------------------------------------
const DEFAULT_APP_ORIGINS = [
  'https://ais-dev-sawujk5izy5ktgjphj2bfu-1059558555854.asia-east1.run.app',
  'https://ais-pre-sawujk5izy5ktgjphj2bfu-1059558555854.asia-east1.run.app',
];

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '*') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(): string[] {
  const list: string[] = [];
  if (process.env.APP_URL) {
    const norm = normalizeOrigin(process.env.APP_URL);
    if (norm) list.push(norm);
  }
  if (process.env.ALLOWED_ORIGINS) {
    process.env.ALLOWED_ORIGINS.split(',').forEach((entry) => {
      const norm = normalizeOrigin(entry);
      if (norm) list.push(norm);
    });
  }
  if (list.length === 0) {
    list.push(...DEFAULT_APP_ORIGINS);
  }
  return Array.from(new Set(list));
}

export function isAllowedOrigin(origin: string | undefined, reqHost?: string): boolean {
  if (!origin) return true; // same-origin / non-browser request
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const hostHeader = String(reqHost || '').split(',')[0].trim().toLowerCase();
    if (hostHeader && url.host.toLowerCase() === hostHeader) return true;
    const normalized = `${url.protocol}//${url.host}`.toLowerCase();
    const allowlist = parseAllowedOrigins();
    if (allowlist.includes(normalized)) return true;
    // Allow exact TeenConnect AI Studio origins and localhost in non-production
    if (process.env.NODE_ENV !== 'production') {
      if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return true;
      if (DEFAULT_APP_ORIGINS.includes(normalized)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function csrfOriginGuard(req: Request, res: Response, next: NextFunction) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const fullPath = (req.originalUrl || `${req.baseUrl || ''}${req.path || ''}`).split('?')[0];
  if (!fullPath.startsWith('/api/')) return next();

  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) return next(); // Bearer header requests aren't CSRF-vulnerable

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && !isAllowedOrigin(origin, host)) {
    logEvent('warn', 'csrf_origin_blocked', { path: fullPath, origin });
    res.status(403).json({ error: 'Request origin is not permitted.' });
    return;
  }
  next();
}

// ------------------------------------------------------------
// Magic-Byte File Signature Validation for Uploads
// ------------------------------------------------------------
export function verifyFileSignature(baseMime: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  const hex4 = buf.subarray(0, 4).toString('hex');
  const ascii4 = buf.subarray(0, 4).toString('ascii');
  const ascii12 = buf.subarray(0, Math.min(12, buf.length)).toString('ascii');

  switch (baseMime) {
    case 'image/png':
      return hex4 === '89504e47';
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/gif':
      return ascii4 === 'GIF8';
    case 'image/webp':
      return buf.length >= 12 && ascii4 === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'video/mp4':
    case 'audio/mp4':
    case 'audio/x-m4a':
      return buf.length >= 12 && (ascii12.includes('ftyp') || ascii12.includes('moov'));
    case 'video/webm':
    case 'audio/webm':
      return hex4 === '1a45dfa3';
    case 'audio/ogg':
      return ascii4 === 'OggS';
    case 'audio/wav':
      return buf.length >= 12 && ascii4 === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE';
    case 'audio/mpeg':
      return ascii12.startsWith('ID3') || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
    case 'audio/aac':
      return (buf[0] === 0xff && (buf[1] & 0xf0) === 0xf0) || ascii4 === 'ADIF';
    case 'application/pdf':
      return ascii4 === '%PDF';
    default:
      return false;
  }
}

export function isSafeHttpOrRelativeUrl(url: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
