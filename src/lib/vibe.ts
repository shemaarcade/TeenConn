import { doc, updateDoc, increment, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

export type VibeDimension = 'creativity' | 'social' | 'conversations' | 'faceoffs' | 'live';

const DEFAULT_POINTS: Record<VibeDimension, number> = {
  creativity: 6,
  social: 3,
  conversations: 2,
  faceoffs: 4,
  live: 5,
};

export async function recordVibeContribution(
  uid: string,
  dimension: VibeDimension,
  customPoints?: number
): Promise<void> {
  const pts = Math.max(0, Math.min(20, customPoints ?? DEFAULT_POINTS[dimension]));
  if (pts === 0) return;

  const fieldMap: Record<VibeDimension, string> = {
    creativity: 'vibeCreativity',
    social: 'vibeSocial',
    conversations: 'vibeConversations',
    faceoffs: 'vibeFaceOffs',
    live: 'vibeLive',
  };

  try {
    await updateDoc(doc(db, 'users', uid), {
      vibeScore: increment(pts),
      [fieldMap[dimension]]: increment(pts),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-fatal contribution update
    console.warn('Vibe update skipped:', err);
  }
}
