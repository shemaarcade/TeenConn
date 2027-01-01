export type NavSection =
  | 'home'
  | 'friends'
  | 'trending'
  | 'faceoff'
  | 'reels'
  | 'moods'
  | 'live'
  | 'messages'
  | 'notifications'
  | 'communities'
  | 'memories'
  | 'studio'
  | 'calendar'
  | 'askvox'
  | 'create'
  | 'profile'
  | 'games'
  | 'settings'
  | 'admin';

export type AdminRoleType = 'super_admin' | 'admin' | 'moderator' | 'support';

export interface MusicTrackInfo {
  trackId: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  previewUrl?: string;
  durationSec?: number;
}

export interface ImageEditState {
  filter: string;
  brightness: number; // 50-150
  contrast: number;   // 50-150
  saturate: number;   // 0-200
  hueRotate: number;  // -180 to 180
  warmth: number;     // 0-60 (sepia %)
  cropAspect?: 'original' | '1:1' | '4:5' | '9:16' | '16:9';
  cropZoom?: number;  // 1-2.5
}

export type TextAnimationType = 'none' | 'fade' | 'bounce' | 'slide' | 'glow' | 'typewriter';

export interface TextOverlay {
  text: string;
  color: string;
  bg: 'none' | 'dark' | 'lime' | 'light';
  xPct?: number; // 5-95
  yPct: number;  // 5-95
  size: 'sm' | 'md' | 'lg';
  fontSize?: number; // numeric px 12-72
  animation?: TextAnimationType;
}

export interface UserProfile {
  uid: string;
  firstName?: string;
  lastName?: string;
  displayName: string; // nickname or full name
  username: string;
  email?: string;
  phone?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  hasSecurityQuestion?: boolean;
  securityQuestion?: string;
  securityQuestionUpdatedAt?: string;
  birthDate?: string;
  gender?: string;
  bio?: string;
  link?: string;
  broadLocation?: string;
  photoUrl?: string;
  coverUrl?: string;
  profileTheme?: string;
  isPrivate: boolean;
  isVerified?: boolean;
  role?: AdminRoleType | 'member';
  status: 'active' | 'restricted' | 'suspended';
  interests?: string[];
  contactsSynced?: boolean;
  accountType?: 'community' | 'blogger' | 'content_creator' | 'programmer' | 'designer' | 'other';
  heardFrom?: string;
  watchPreferences?: string[];
  onboardingDone?: boolean;
  isBirthday?: boolean;
  birthdayGiftClaimedYear?: number;
  blockedIds?: string[];
  restrictedIds?: string[];
  hiddenWords?: string[];
  allowMentions?: 'everyone' | 'following' | 'none';
  allowMessageRequests?: boolean;
  showActiveStatus?: 'everyone' | 'friends' | 'nobody';
  showReadReceipts?: 'everyone' | 'friends' | 'nobody';
  showTypingIndicator?: 'everyone' | 'friends' | 'nobody';
  notificationPrefs?: {
    likes: boolean;
    comments: boolean;
    mentions: boolean;
    messages: boolean;
    birthdays: boolean;
    news: boolean;
  };
  freeAdsUsed?: number;
  deactivated?: boolean;
  storyArchiveEnabled?: boolean;
  personalizationEnabled?: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  vibeScore: number;
  vibeCreativity?: number;
  vibeSocial?: number;
  vibeConversations?: number;
  vibeFaceOffs?: number;
  vibeLive?: number;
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
  mutualFriendsCount?: number;
  mutualFriendsPreview?: Array<{ uid: string; displayName: string; username: string; photoUrl?: string }>;
  followsYou?: boolean;
  lastActiveAt?: string;
  isOnline?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CookieConsent {
  essential: true;
  functional: boolean;
  analytics: boolean;
  personalization: boolean;
  updatedAt: string;
}

export interface CommentItem {
  id: string;
  postId: string;
  parentId?: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  content: string;
  likesCount?: number;
  likedBy?: string[];
  status: 'active' | 'removed';
  createdAt: string;
}

export interface PostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  authorVibeScore?: number;
  authorIsVerified?: boolean;
  kind: 'post' | 'reel' | 'repost';
  content: string;
  mediaUrl?: string;
  mediaType: 'none' | 'image' | 'video';
  filterPreset?: string;
  imageEdit?: ImageEditState;
  textOverlay?: TextOverlay | null;
  music?: MusicTrackInfo | null;
  audioTrack?: string;
  category: string;
  visibility: 'public' | 'followers' | 'private';
  status: 'active' | 'hidden' | 'removed';
  allowDownload?: boolean;
  originalPostId?: string;
  originalAuthorUsername?: string;
  mentions?: string[];
  tags?: string[];
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  savesCount: number;
  likedBy?: string[];
  savedBy?: string[];
  comments?: CommentItem[];
  createdAt: string;
  updatedAt: string;
}

export interface StoryViewer {
  uid: string;
  displayName: string;
  username: string;
  photoUrl?: string;
  viewedAt: string;
}

export interface StoryComment {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  text: string;
  createdAt: string;
}

export interface StoryItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  authorVibeScore?: number;
  authorIsVerified?: boolean;
  mediaUrl?: string;
  mediaType: 'text' | 'image' | 'video';
  caption?: string;
  gradient?: string;
  imageEdit?: ImageEditState;
  textOverlay?: TextOverlay | null;
  music?: MusicTrackInfo | null;
  includeLyrics?: boolean;
  lyricsSnippet?: string;
  lyricsStyle?: {
    color: string;
    bg: 'dark' | 'lime' | 'light' | 'none';
    fontSize: number;
    animation: TextAnimationType;
    yPct: number;
    fontStyle: 'italic' | 'normal';
  } | null;
  likedBy?: string[];
  mentions?: string[];
  dailyDropTheme?: string;
  dailyDropDate?: string;
  visibility: 'public' | 'followers';
  status: 'active' | 'archived' | 'removed';
  archivedAt?: string;
  isExpired?: boolean;
  reactionsCount: number;
  viewers: StoryViewer[];
  comments: StoryComment[];
  expiresAt: string;
  createdAt: string;
}

export interface MoodItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  moodLabel: string;
  caption?: string;
  gradient: string;
  music?: MusicTrackInfo | null;
  visibility: 'public' | 'followers' | 'private';
  reactionsCount: number;
  status: 'active' | 'archived' | 'removed';
  expiresAt: string;
  createdAt: string;
}

export interface FaceOffOption {
  id: string;
  label: string;
  mediaUrl?: string;
}

export interface FaceOffItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  kind: 'classic' | 'multi';
  question: string;
  category: string;
  audience: 'public' | 'followers';
  options: FaceOffOption[];
  voteCounts: Record<string, number>;
  votes: Record<string, string>; // uid -> optionId
  voters?: Array<{ uid: string; displayName: string; username: string; photoUrl?: string; optionId: string }>;
  totalVotes: number;
  music?: MusicTrackInfo | null;
  isDaily?: boolean;
  status: 'open' | 'closed' | 'removed';
  endsAt: string;
  createdAt: string;
}

export interface MoodPlaylistItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  title: string;
  cadence: 'daily' | 'weekly';
  note?: string;
  tracks: MusicTrackInfo[];
  likesCount: number;
  createdAt: string;
}

export interface CommunityTopicItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  title: string;
  body: string;
  likesCount: number;
  createdAt: string;
}

export interface AdOrderItem {
  id: string;
  ownerId: string;
  ownerUsername: string;
  title: string;
  body: string;
  targetUrl?: string;
  mediaUrl?: string;
  mediaType?: 'none' | 'image' | 'video';
  paymentMethod: 'free' | 'momo' | 'airtel' | 'card_later';
  paymentNumber?: string;
  paymentRef?: string;
  amountRwf: number;
  status: 'active' | 'pending_review' | 'rejected';
  createdAt: string;
}

export interface HelpQuestionItem {
  id: string;
  userId: string;
  username: string;
  question: string;
  answer?: string;
  status: 'open' | 'answered';
  createdAt: string;
}

export interface LiveParticipantProfile {
  uid: string;
  displayName: string;
  username: string;
  photoUrl?: string;
  role: 'host' | 'participant';
}

export interface LiveSessionItem {
  id: string;
  hostId: string;
  hostName: string;
  hostUsername: string;
  hostPhotoUrl?: string;
  title: string;
  description?: string;
  sessionType: 'music' | 'listening' | 'audio' | 'video' | 'watch' | 'fashion' | 'creative';
  status: 'live' | 'scheduled' | 'ended';
  participantsCount: number;
  viewersCount?: number;
  participantIds?: string[];
  participantProfiles?: LiveParticipantProfile[];
  invitedUserIds?: string[];
  pendingRequestUserIds?: string[];
  pendingRequestProfiles?: Array<{ uid: string; displayName: string; username: string; photoUrl?: string }>;
  createdAt: string;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderPhotoUrl?: string;
  type?:
    | 'text'
    | 'image'
    | 'video'
    | 'audio'
    | 'voice'
    | 'document'
    | 'file'
    | 'folder'
    | 'poll'
    | 'sticker'
    | 'event'
    | 'contact'
    | 'story_reply'
    | 'post_share'
    | 'call';
  text: string;
  mediaUrl?: string;
  fileName?: string;
  viewLimit?: 1 | 2;
  viewsBy?: Record<string, number>;
  poll?: { question: string; options: string[]; votes?: Record<string, number> };
  meta?: Record<string, any>;
  replyTo?: { id: string; senderName: string; text: string; type?: string };
  forwardedFrom?: string;
  editedAt?: string;
  storyReply?: { storyId: string; caption?: string; mediaUrl?: string; mediaType?: string };
  postShare?: { postId: string; authorUsername: string; content?: string; mediaUrl?: string; mediaType?: string };
  readBy?: string[];
  seenBy?: string[];
  savedBy?: string[];
  reactions?: Record<string, string[]>;
  createdAt: string;
}

export interface ConversationItem {
  id: string;
  isGroup: boolean;
  title: string;
  displayTitle?: string;
  avatarUrl?: string;
  peer?: UserProfile | null;
  memberProfiles?: UserProfile[];
  creatorId: string;
  memberIds: string[];
  adminIds: string[];
  messages: MessageItem[];
  savedBy?: string[];
  unreadCount?: number;
  bgThemes?: Record<string, { theme: string; imageUrl?: string }>;
  sharedBgTheme?: { theme: string; imageUrl?: string };
  lastMessageText: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  type: string;
  message: string;
  targetId?: string;
  targetType?: string;
  isRead: boolean;
  createdAt: string;
}

export interface CommunityItem {
  id: string;
  name: string;
  description?: string;
  category: string;
  creatorId: string;
  isPrivate: boolean;
  memberIds: string[];
  membersCount: number;
  topics?: CommunityTopicItem[];
  createdAt: string;
}

export interface ChallengeItem {
  id: string;
  title: string;
  description?: string;
  category: string;
  cadence: 'daily' | 'weekly' | 'community';
  creatorId: string;
  entriesCount: number;
  status: 'active' | 'ended';
  endsAt: string;
  createdAt: string;
}

export interface CommunityEventItem {
  id: string;
  title: string;
  description?: string;
  category: string;
  startsAt: string;
  hostName?: string;
  creatorId: string;
  status: 'scheduled' | 'cancelled';
  createdAt: string;
}

export interface MemoryItem {
  id: string;
  ownerId: string;
  title: string;
  note?: string;
  collection: string;
  mediaUrl?: string;
  momentDate?: string;
  isPrivate: boolean;
  createdAt: string;
}

export interface ReportItem {
  id: string;
  reporterId: string;
  targetType: 'post' | 'reel' | 'story' | 'faceoff' | 'user' | 'comment' | 'live';
  targetId: string;
  reason: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  category: 'update' | 'maintenance' | 'feature' | 'community';
  authorId: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorEmail?: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: string;
  createdAt: string;
}

export type SecurityEventType =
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

export interface SecurityEventItem {
  id: string;
  type: SecurityEventType;
  actorUid?: string;
  username?: string;
  maskedContact?: string;
  field?: string;
  summary: string;
  ipHash?: string;
  createdAt: string;
}

export interface SecuritySummary {
  registrationAttempts: number;
  successfulRegistrations: number;
  duplicateAttempts: number;
  recoveryAttempts: number;
  failedRecoveries: number;
  recoveryLockouts: number;
  completedResets: number;
  failedLogins: number;
}

export interface PlatformSettings {
  appName: string;
  tagline: string;
  logoUrl?: string;
  iconUrl?: string;
  primaryColor: string;
  secondaryColor?: string;
  radiusPreset?: 'crisp' | 'balanced' | 'soft';
  fontPreset?: 'bricolage' | 'jakarta' | 'manrope';
  maintenanceMode: boolean;
  announcementBanner?: string;
  cookieNoticeText?: string;
  hiddenModules?: string[];
  moduleLabels?: Record<string, string>;
  vibeRules?: {
    post: number;
    reel: number;
    comment: number;
    faceoff: number;
    live: number;
    mood: number;
  };
  appVersion?: string;
  releaseNotes?: string;
  publicAppUrl?: string;
  sessionConfig?: {
    inactivityHours: number;
    rememberMeDays: number;
    allowPersistentLogin: boolean;
  };
  storageConfig?: {
    storyExpiryHours: number;
    defaultStoryArchiveEnabled: boolean;
    maxUploadMb: number;
  };
  searchConfig?: {
    enabled: boolean;
    includeBioAndInterests: boolean;
    includeStories: boolean;
    includeGroups: boolean;
  };
  recommendationConfig?: {
    enabled: boolean;
    boostInterests: boolean;
    boostFollowing: boolean;
    boostEngagement: boolean;
    boostTrending: boolean;
  };
  pwaConfig?: {
    autoCheckIntervalMinutes: number;
    autoUpdatePrompt: boolean;
    allowShare: boolean;
  };
  updatedAt?: string;
}

export interface SessionItem {
  id: string;
  deviceLabel: string;
  rememberMe: boolean;
  requirePasswordNextTime: boolean;
  locked: boolean;
  inactivityHours: number;
  lastActiveAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  text: string;
  ts: string;
  sources?: Array<{ url: string; title?: string }>;
  images?: Array<{ url: string; title: string; sourceUrl?: string }>;
}
