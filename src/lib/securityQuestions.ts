export const SECURITY_QUESTIONS = [
  'What was the name of your first school?',
  'What is the name of your childhood best friend?',
  'What was your childhood nickname?',
  'What is the name of a memorable place from your childhood?',
  "What was your first pet's name?",
  'What city were you born in?',
] as const;

export type SecurityQuestion = (typeof SECURITY_QUESTIONS)[number];

export function normalizeEmailInput(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function normalizePhoneInput(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return `+${cleaned.slice(1).replace(/\+/g, '')}`;
  }
  return cleaned.replace(/\+/g, '');
}

export function normalizeSecurityAnswerInput(raw: string): string {
  return String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
