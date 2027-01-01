import React, { useEffect, useRef, useState } from 'react';
import {
  MessageCircle,
  Send,
  Search,
  Users,
  Bookmark,
  Phone,
  Video,
  Mic,
  Square,
  Smile,
  Paperclip,
  Image as ImageIcon,
  FileText,
  Folder,
  Music2,
  BarChart2,
  Sparkles,
  Calendar,
  Contact,
  Camera,
  Check,
  CheckCheck,
  Trash2,
  Eye,
  Lock,
  X,
  Plus,
  Palette,
  Upload,
  Reply,
  Forward,
  MoreVertical,
  Pencil,
  Copy,
  Download,
  ChevronLeft,
  LogOut,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { apiFetch } from '../lib/api';
import { formatRelativeTime, safeUrl, uploadMediaFile } from '../lib/utils';
import type { ConversationItem, MessageItem, UserProfile } from '../types';
import { Avatar } from '../components/Avatar';
import { ConfirmModal } from '../components/ConfirmModal';
import { VibeBadge } from '../components/VibeBadge';

const EMOJIS = [
  '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '😉', '😊', '😇',
  '🥰', '😍', '🤩', '😘', '😚', '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗',
  '🤭', '🤫', '🤔', '🤐', '🤨', '😐', '😑', '😶', '😏', '😒', '🙄', '😬',
  '😌', '😔', '😪', '😴', '😷', '🤒', '🤕', '🤢', '🥵', '🥶', '🥴', '😵',
  '🤯', '🤠', '🥳', '😎', '🤓', '🧐', '😕', '😟', '🙁', '😮', '😯', '😲',
  '😳', '🥺', '😦', '😢', '😭', '😱', '😖', '😞', '😤', '😡', '🤬', '😈',
  '💀', '👻', '👽', '🤖', '💩', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤',
  '🤍', '💔', '💖', '💯', '🔥', '✨', '⚡', '🌟', '🎉', '🎊', '🙌', '👏',
  '👍', '👎', '👌', '✌️', '🤞', '🫶', '🙏', '💪', '🎧', '🎶', '📸', '🚀',
];

const CHAT_THEMES: Array<{ id: string; label: string; style: React.CSSProperties }> = [
  { id: 'default', label: 'Default', style: {} },
  { id: 'lime-glow', label: 'Lime Glow', style: { background: 'radial-gradient(circle at top right, rgba(163,230,53,0.18), transparent 60%), #090c06' } },
  { id: 'midnight', label: 'Midnight', style: { background: 'linear-gradient(160deg, #090d16 0%, #111827 50%, #05080f 100%)' } },
  { id: 'forest', label: 'Forest', style: { background: 'linear-gradient(160deg, #052e16 0%, #14532d 50%, #061b0e 100%)' } },
  { id: 'ocean', label: 'Ocean', style: { background: 'linear-gradient(160deg, #082f49 0%, #0c4a6e 50%, #05131f 100%)' } },
  { id: 'sunset', label: 'Sunset', style: { background: 'linear-gradient(160deg, #450a0a 0%, #7c2d12 50%, #1a0b07 100%)' } },
  { id: 'purple', label: 'Neon Dusk', style: { background: 'linear-gradient(160deg, #2e1065 0%, #581c87 50%, #0f0720 100%)' } },
];

const MIC_PERM_KEY = 'tc_mic_granted_v1';

const STICKERS = ['🔥 LIT', '💚 LIME VIBES', '✨ ICONIC', '😂 DEAD', '🫶 BESTIE', '👑 SLAY', '🎉 WOOHOO', '🚀 LET’S GO'];

export function MessagesPage() {
  const {
    user,
    activeConversationId,
    setActiveConversationId,
    openUserProfile,
    activeStoryAuthorIds,
    openStoryModalForUser,
    refreshUnreadCount,
    showToast,
  } = useApp();
  const { typingByConv, sendTyping, startCall } = useRealtime();
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [filterTab, setFilterTab] = useState<'all' | 'saved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [text, setText] = useState('');

  // Modals / Popovers
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupSelected, setGroupSelected] = useState<string[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [peerChoiceOpen, setPeerChoiceOpen] = useState<UserProfile | null>(null);
  const [micPromptOpen, setMicPromptOpen] = useState(false);

  // Poll / Event inputs
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState(['', '']);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');

  // Upload view-once / view-twice mode (ALWAYS user choice, defaults to Normal = 0)
  const [viewLimit, setViewLimit] = useState<0 | 1 | 2>(0);
  const [viewingMedia, setViewingMedia] = useState<MessageItem | null>(null);

  // Reply / Edit / Forward / Message Actions menu (fixed popover on desktop, bottom sheet on mobile)
  const [replyingTo, setReplyingTo] = useState<{ id: string; senderName: string; text: string; type?: string } | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [msgMenuState, setMsgMenuState] = useState<{ msg: MessageItem; top: number; left: number; mine: boolean } | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<MessageItem | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(Boolean(activeConversationId));

  // Group Details modal state
  const [groupDetailsOpen, setGroupDetailsOpen] = useState(false);
  const [groupEditTitle, setGroupEditTitle] = useState('');
  const [groupSaving, setGroupSaving] = useState(false);
  const [groupAddOpen, setGroupAddOpen] = useState(false);
  const [groupAddSelected, setGroupAddSelected] = useState<string[]>([]);
  const [groupLeaveConfirm, setGroupLeaveConfirm] = useState(false);
  const [groupDeleteConfirm, setGroupDeleteConfirm] = useState(false);
  const groupPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Pending wallpaper change asking scope for groups ("Only me" vs "Everyone in this group")
  const [pendingThemeChoice, setPendingThemeChoice] = useState<{ theme: string; imageUrl: string } | null>(null);

  // Voice Note Recording + remembered mic permission stream
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordMimeRef = useRef<string>('audio/webm');
  const cancelRecordRef = useRef(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  // Hidden file inputs
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const bgUploadRef = useRef<HTMLInputElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Close message action menu on Escape or outside click
  useEffect(() => {
    if (!msgMenuState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMsgMenuState(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [msgMenuState]);

  useEffect(() => {
    return () => {
      micStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      micStreamRef.current = null;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  const load = async () => {
    try {
      const [cRes, uRes] = await Promise.all([
        apiFetch<{ conversations: ConversationItem[] }>('/api/conversations'),
        apiFetch<{ users: UserProfile[] }>('/api/users'),
      ]);
      const list = cRes.conversations || [];
      setConversations(list);
      setMembers((uRes.users || []).filter((u) => u.uid !== user?.uid));
      if (!activeConversationId && list.length > 0) setActiveConversationId(list[0].id);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeConv = conversations.find((c) => c.id === activeConversationId) || null;

  // Mark active conversation read automatically
  useEffect(() => {
    if (!activeConv || !activeConv.unreadCount) return;
    apiFetch(`/api/conversations/${activeConv.id}/read`, { method: 'POST' })
      .then(() => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConv.id
              ? {
                  ...c,
                  unreadCount: 0,
                  messages: (c.messages || []).map((m) => ({
                    ...m,
                    readBy: Array.from(new Set([...(m.readBy || []), user?.uid || ''])),
                  })),
                }
              : c
          )
        );
        refreshUnreadCount();
      })
      .catch(() => {});
  }, [activeConv?.id, activeConv?.unreadCount, user?.uid, refreshUnreadCount]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.messages?.length]);

  // Voice recording elapsed timer
  useEffect(() => {
    if (!recording) {
      setRecordSeconds(0);
      return;
    }
    const t = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  // Listen for live real-time messages & read receipts from RealtimeProvider
  useEffect(() => {
    const onLiveMsg = (ev: Event) => {
      const detail = (ev as CustomEvent<{ conversationId: string; message: MessageItem }>).detail;
      if (!detail?.conversationId || !detail?.message) return;
      const { conversationId, message } = detail;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conversationId);
        if (!exists) {
          load();
          return prev;
        }
        return prev.map((c) => {
          if (c.id !== conversationId) return c;
          const alreadyHas = (c.messages || []).some((m) => m.id === message.id);
          if (alreadyHas) return c;
          const isIncoming = message.senderId !== user?.uid;
          const isViewing = conversationId === activeConversationId;
          if (isIncoming && isViewing) {
            apiFetch(`/api/conversations/${conversationId}/read`, { method: 'POST' }).catch(() => {});
          }
          return {
            ...c,
            messages: [...(c.messages || []), message],
            lastMessageText: message.text || `[${message.type || 'attachment'}]`,
            lastMessageAt: message.createdAt,
            unreadCount: isIncoming && !isViewing ? (c.unreadCount || 0) + 1 : c.unreadCount || 0,
          };
        });
      });
    };

    const onLiveRead = (ev: Event) => {
      const detail = (ev as CustomEvent<{ conversationId: string; readerId: string }>).detail;
      if (!detail?.conversationId || !detail?.readerId) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== detail.conversationId
            ? c
            : {
                ...c,
                messages: (c.messages || []).map((m) => ({
                  ...m,
                  readBy: Array.from(new Set([...(m.readBy || []), detail.readerId])),
                  seenBy:
                    m.senderId !== detail.readerId
                      ? Array.from(new Set([...(m.seenBy || []), detail.readerId]))
                      : m.seenBy || [],
                })),
              }
        )
      );
    };

    const onGroupUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        conversationId: string;
        event: string;
        conversation?: ConversationItem;
      }>).detail;
      if (!detail?.conversationId) return;
      if (detail.event === 'deleted') {
        setConversations((prev) => prev.filter((c) => c.id !== detail.conversationId));
        if (activeConversationId === detail.conversationId) {
          setActiveConversationId(null);
          setMobileThreadOpen(false);
          setGroupDetailsOpen(false);
        }
        return;
      }
      if (detail.conversation) {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === detail.conversationId);
          if (!exists) return [detail.conversation!, ...prev];
          return prev.map((c) => (c.id === detail.conversationId ? detail.conversation! : c));
        });
      }
    };

    const onChatReaction = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        conversationId: string;
        messageId: string;
        reactions: Record<string, string[]>;
      }>).detail;
      if (!detail?.conversationId || !detail?.messageId) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== detail.conversationId
            ? c
            : {
                ...c,
                messages: (c.messages || []).map((m) =>
                  m.id === detail.messageId ? { ...m, reactions: detail.reactions } : m
                ),
              }
        )
      );
    };

    window.addEventListener('tc-chat-message', onLiveMsg);
    window.addEventListener('tc-chat-read', onLiveRead);
    window.addEventListener('tc-group-updated', onGroupUpdated);
    window.addEventListener('tc-chat-reaction', onChatReaction);
    return () => {
      window.removeEventListener('tc-chat-message', onLiveMsg);
      window.removeEventListener('tc-chat-read', onLiveRead);
      window.removeEventListener('tc-group-updated', onGroupUpdated);
      window.removeEventListener('tc-chat-reaction', onChatReaction);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId, user?.uid]);



  const sendPayload = async (payload: Record<string, any>, targetConvId?: string) => {
    const convId = targetConvId || activeConv?.id;
    if (!convId) return;
    try {
      const finalPayload =
        !targetConvId && replyingTo
          ? { ...payload, replyTo: replyingTo }
          : payload;
      const res = await apiFetch<{ message: MessageItem }>(`/api/conversations/${convId}/messages`, {
        method: 'POST',
        body: JSON.stringify(finalPayload),
      });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: [...(c.messages || []), res.message],
                lastMessageText: res.message.text || `[${res.message.type || 'attachment'}]`,
                lastMessageAt: res.message.createdAt,
              }
            : c
        )
      );
      if (!targetConvId) {
        setReplyingTo(null);
        setAttachOpen(false);
        setEmojiOpen(false);
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not send message.', 'error');
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !activeConv) return;
    const msgText = text.trim();

    if (editingMsg) {
      try {
        const res = await apiFetch<{ message: MessageItem }>(
          `/api/conversations/${activeConv.id}/messages/${editingMsg.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ text: msgText }),
          }
        );
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConv.id
              ? {
                  ...c,
                  messages: (c.messages || []).map((m) => (m.id === editingMsg.id ? res.message : m)),
                  lastMessageText:
                    c.messages[c.messages.length - 1]?.id === editingMsg.id
                      ? res.message.text
                      : c.lastMessageText,
                }
              : c
          )
        );
        setEditingMsg(null);
        setText('');
        showToast('Message updated.', 'success');
      } catch (err: any) {
        showToast(err?.message || 'Could not edit message.', 'error');
      }
      return;
    }

    setText('');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    sendTyping(activeConv.id, false);
    await sendPayload({ type: 'text', text: msgText });
  };

  const handleForwardTo = async (destConv: ConversationItem) => {
    if (!forwardingMsg) return;
    const m = forwardingMsg;
    setForwardingMsg(null);
    await sendPayload(
      {
        type: m.type || 'text',
        text: m.text || '',
        mediaUrl: m.mediaUrl,
        fileName: m.fileName,
        meta: m.meta,
        forwardedFrom: m.forwardedFrom || m.senderName || 'Member',
      },
      destConv.id
    );
    showToast(`Forwarded to ${destConv.displayTitle || destConv.title}`, 'success');
  };

  const jumpToMessage = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(id);
    setTimeout(() => setHighlightedMsgId((cur) => (cur === id ? null : cur)), 1800);
  };

  const handleFileAttach = async (file: File, forceType: string) => {
    try {
      const uploaded = await uploadMediaFile(file);
      const chosenLimit = (forceType === 'image' || forceType === 'video') && viewLimit > 0 ? viewLimit : undefined;
      await sendPayload({
        type: forceType,
        mediaUrl: uploaded.url,
        fileName: uploaded.fileName || file.name,
        text: forceType === 'folder' ? `Shared folder file: ${file.name}` : '',
        viewLimit: chosenLimit,
      });
      if (chosenLimit) {
        showToast(`Sent as View ${chosenLimit === 1 ? 'Once' : 'Twice'}!`, 'success');
        setViewLimit(0); // Reset back to Normal so view-once is never sticky
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not attach file.', 'error');
    }
  };

  const pickAudioMimeType = () => {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/ogg',
    ];
    return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  };

  const mimeToExt = (mime: string) => {
    const clean = mime.toLowerCase();
    if (clean.includes('mp4') || clean.includes('m4a')) return 'm4a';
    if (clean.includes('ogg')) return 'ogg';
    if (clean.includes('aac')) return 'aac';
    return 'webm';
  };

  const beginActualRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Voice recording is not supported in this browser or requires HTTPS.', 'error');
      return;
    }
    try {
      let stream = micStreamRef.current;
      if (!stream || stream.getTracks().every((tr) => tr.readyState === 'ended')) {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        micStreamRef.current = stream;
      }
      try {
        localStorage.setItem(MIC_PERM_KEY, '1');
      } catch {
        // ignore
      }
      const chosenMime = pickAudioMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      recordMimeRef.current = recorder.mimeType || chosenMime || 'audio/webm';
      cancelRecordRef.current = false;
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onerror = () => {
        showToast('Recording error — please check your microphone.', 'error');
        setRecording(false);
        recorderRef.current = null;
      };
      recorder.onstop = async () => {
        const wasCanceled = cancelRecordRef.current;
        const mime = (recordMimeRef.current || 'audio/webm').split(';')[0];
        const parts = [...chunksRef.current];
        chunksRef.current = [];
        if (wasCanceled) {
          showToast('Voice note canceled.', 'info');
          return;
        }
        const blob = new Blob(parts, { type: mime });
        if (parts.length === 0 || blob.size === 0) {
          showToast('No audio was captured. Hold and speak briefly before sending.', 'error');
          return;
        }
        const ext = mimeToExt(mime);
        try {
          const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });
          const uploaded = await uploadMediaFile(file);
          await sendPayload({ type: 'voice', mediaUrl: uploaded.url, fileName: 'Voice note', text: '' });
          showToast('Voice note sent!', 'success');
        } catch (err: any) {
          showToast(err?.message || 'Could not upload voice note.', 'error');
        }
      };
      // Flush audio chunks every 250ms so short voice notes are never empty
      recorder.start(250);
      recorderRef.current = recorder;
      setRecording(true);
    } catch (err: any) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow it in your browser settings to send voice notes.'
          : err?.name === 'NotFoundError'
            ? 'No microphone was found on this device.'
            : err?.message || 'Could not start microphone recording.';
      showToast(msg, 'error');
    }
  };

  const startVoiceRecord = async () => {
    let remembered = false;
    try {
      remembered = localStorage.getItem(MIC_PERM_KEY) === '1';
    } catch {
      remembered = false;
    }
    if (remembered) {
      await beginActualRecording();
      return;
    }
    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (perm.state === 'granted') {
          try {
            localStorage.setItem(MIC_PERM_KEY, '1');
          } catch {
            // ignore
          }
          await beginActualRecording();
          return;
        }
      }
    } catch {
      // permissions API unavailable
    }
    setMicPromptOpen(true);
  };

  const stopVoiceRecord = () => {
    cancelRecordRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    recorderRef.current = null;
    setRecording(false);
  };

  const cancelVoiceRecord = () => {
    cancelRecordRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    recorderRef.current = null;
    setRecording(false);
  };

  const applyChatTheme = async (theme: string, imageUrl = '', scope: 'me' | 'everyone' = 'me') => {
    if (!activeConv || !user) return;
    try {
      const res = await apiFetch<{ conversation?: ConversationItem }>(`/api/conversations/${activeConv.id}/theme`, {
        method: 'PATCH',
        body: JSON.stringify({ bgTheme: theme, bgImageUrl: imageUrl, scope }),
      });
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== activeConv.id) return c;
          if (res.conversation) return res.conversation;
          return {
            ...c,
            bgThemes: { ...(c.bgThemes || {}), [user.uid]: { theme, imageUrl } },
          };
        })
      );
      showToast(
        scope === 'everyone'
          ? 'Group wallpaper updated for everyone!'
          : imageUrl
          ? 'Chat wallpaper updated for you!'
          : 'Chat theme updated for you!',
        'success'
      );
    } catch {
      showToast('Could not save chat theme.', 'error');
    }
  };

  const selectThemeOrPromptScope = (theme: string, imageUrl = '') => {
    if (activeConv?.isGroup) {
      setThemeOpen(false);
      setPendingThemeChoice({ theme, imageUrl });
    } else {
      void applyChatTheme(theme, imageUrl, 'me');
      setThemeOpen(false);
    }
  };

  const handleUploadBgImage = async (file: File) => {
    try {
      const res = await uploadMediaFile(file);
      selectThemeOrPromptScope('custom', res.url);
    } catch (err: any) {
      showToast(err?.message || 'Could not upload wallpaper.', 'error');
    }
  };

  const handleReactMessage = async (msgId: string, emoji: string) => {
    if (!activeConv) return;
    try {
      const res = await apiFetch<{ reactions: Record<string, string[]> }>(
        `/api/conversations/${activeConv.id}/messages/${msgId}/react`,
        { method: 'POST', body: JSON.stringify({ emoji }) }
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== activeConv.id
            ? c
            : {
                ...c,
                messages: (c.messages || []).map((m) =>
                  m.id === msgId ? { ...m, reactions: res.reactions } : m
                ),
              }
        )
      );
    } catch {
      showToast('Could not add reaction.', 'error');
    }
  };

  const handleRenameGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv?.isGroup || !groupEditTitle.trim()) return;
    setGroupSaving(true);
    try {
      const res = await apiFetch<{ conversation: ConversationItem }>(`/api/conversations/${activeConv.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: groupEditTitle.trim() }),
      });
      setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? res.conversation : c)));
      showToast('Group name updated!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not rename group.', 'error');
    } finally {
      setGroupSaving(false);
    }
  };

  const handleUploadGroupPhoto = async (file: File) => {
    if (!activeConv?.isGroup) return;
    setGroupSaving(true);
    try {
      const up = await uploadMediaFile(file);
      const res = await apiFetch<{ conversation: ConversationItem }>(`/api/conversations/${activeConv.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: up.url }),
      });
      setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? res.conversation : c)));
      showToast('Group photo updated!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not upload group photo.', 'error');
    } finally {
      setGroupSaving(false);
    }
  };

  const handleAddGroupMembers = async () => {
    if (!activeConv?.isGroup || groupAddSelected.length === 0) return;
    setGroupSaving(true);
    try {
      const res = await apiFetch<{ conversation: ConversationItem; addedCount: number }>(
        `/api/conversations/${activeConv.id}/members`,
        {
          method: 'POST',
          body: JSON.stringify({ memberIds: groupAddSelected }),
        }
      );
      setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? res.conversation : c)));
      setGroupAddSelected([]);
      setGroupAddOpen(false);
      showToast(
        res.addedCount > 0
          ? `Added ${res.addedCount} member${res.addedCount === 1 ? '' : 's'} to the group.`
          : 'No new members could be added (privacy or already in group).',
        res.addedCount > 0 ? 'success' : 'info'
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not add members.', 'error');
    } finally {
      setGroupSaving(false);
    }
  };

  const handleLeaveGroup = async () => {
    if (!activeConv?.isGroup) return;
    setGroupLeaveConfirm(false);
    try {
      await apiFetch(`/api/conversations/${activeConv.id}/leave`, { method: 'POST' });
      setConversations((prev) => prev.filter((c) => c.id !== activeConv.id));
      setActiveConversationId(null);
      setMobileThreadOpen(false);
      setGroupDetailsOpen(false);
      showToast('You left the group.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not leave group.', 'error');
    }
  };

  const handleDeleteGroup = async () => {
    if (!activeConv?.isGroup) return;
    setGroupDeleteConfirm(false);
    try {
      await apiFetch(`/api/conversations/${activeConv.id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== activeConv.id));
      setActiveConversationId(null);
      setMobileThreadOpen(false);
      setGroupDetailsOpen(false);
      showToast('Group deleted for everyone.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not delete group.', 'error');
    }
  };

  const handlePeerHeaderClick = (target: UserProfile | null) => {
    if (activeConv?.isGroup) {
      setGroupEditTitle(activeConv.title || '');
      setGroupAddSelected([]);
      setGroupAddOpen(false);
      setGroupDetailsOpen(true);
      return;
    }
    if (!target) return;
    if (activeStoryAuthorIds.has(target.uid)) {
      setPeerChoiceOpen(target);
    } else {
      openUserProfile(target.uid);
    }
  };

  const startDm = async (target: UserProfile) => {
    try {
      const res = await apiFetch<{ conversation: ConversationItem }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ memberIds: [target.uid], title: target.displayName }),
      });
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === res.conversation.id);
        return exists ? prev : [res.conversation, ...prev];
      });
      setActiveConversationId(res.conversation.id);
      setNewChatOpen(false);
    } catch (err: any) {
      showToast(err?.message || 'Could not start chat.', 'error');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupTitle.trim() || groupSelected.length === 0) {
      showToast('Enter a group name and select at least 1 friend.', 'error');
      return;
    }
    try {
      const res = await apiFetch<{ conversation: ConversationItem }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ isGroup: true, title: groupTitle.trim(), memberIds: groupSelected }),
      });
      setConversations((prev) => [res.conversation, ...prev]);
      setActiveConversationId(res.conversation.id);
      setGroupTitle('');
      setGroupSelected([]);
      setGroupOpen(false);
      showToast('Group chat created!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not create group.', 'error');
    }
  };

  const toggleSaveConv = async () => {
    if (!activeConv) return;
    try {
      const res = await apiFetch<{ saved: boolean; savedBy: string[] }>(`/api/conversations/${activeConv.id}/save`, {
        method: 'POST',
      });
      setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? { ...c, savedBy: res.savedBy } : c)));
      showToast(res.saved ? 'Conversation saved!' : 'Removed from saved.', 'info');
    } catch {
      // ignore
    }
  };

  const toggleSaveMsg = async (msgId: string) => {
    if (!activeConv) return;
    try {
      const res = await apiFetch<{ message: MessageItem }>(
        `/api/conversations/${activeConv.id}/messages/${msgId}/save`,
        { method: 'POST' }
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConv.id
            ? { ...c, messages: c.messages.map((m) => (m.id === msgId ? res.message : m)) }
            : c
        )
      );
    } catch {
      // ignore
    }
  };

  const openViewOnceMedia = async (msg: MessageItem) => {
    if (!activeConv) return;
    try {
      const res = await apiFetch<{ message: MessageItem }>(
        `/api/conversations/${activeConv.id}/messages/${msg.id}/view`,
        { method: 'POST' }
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConv.id
            ? { ...c, messages: c.messages.map((m) => (m.id === msg.id ? res.message : m)) }
            : c
        )
      );
      setViewingMedia(res.message);
    } catch (err: any) {
      showToast(err?.message || 'Media view limit reached.', 'error');
    }
  };

  const handlePollVote = async (msgId: string, optionIndex: number) => {
    if (!activeConv) return;
    try {
      const res = await apiFetch<{ message: MessageItem }>(
        `/api/conversations/${activeConv.id}/messages/${msgId}/poll-vote`,
        { method: 'POST', body: JSON.stringify({ optionIndex }) }
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConv.id
            ? { ...c, messages: c.messages.map((m) => (m.id === msgId ? res.message : m)) }
            : c
        )
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteMsgConfirmed = async () => {
    if (!activeConv || !deleteTarget) return;
    const msgId = deleteTarget;
    setDeleteTarget(null);
    try {
      await apiFetch(`/api/conversations/${activeConv.id}/messages/${msgId}`, { method: 'DELETE' });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConv.id ? { ...c, messages: c.messages.filter((m) => m.id !== msgId) } : c
        )
      );
      showToast('Message deleted.', 'info');
    } catch {
      // ignore
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const visibleConvs = conversations.filter((c) => {
    if (filterTab === 'saved' && !(c.savedBy || []).includes(user?.uid || '')) return false;
    const title = (c.displayTitle || c.title || '').toLowerCase();
    return !q || title.includes(q) || (c.lastMessageText || '').toLowerCase().includes(q);
  });

  const mentionMatch = text.match(/@([a-zA-Z0-9_]*)$/);
  const mentionSuggestions = mentionMatch
    ? members.filter((m) => m.username.toLowerCase().startsWith(mentionMatch[1].toLowerCase())).slice(0, 5)
    : [];

  const convSaved = !!activeConv && !!user && (activeConv.savedBy || []).includes(user.uid);
  const peer = activeConv?.peer || null;
  const formatSecs = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Messages</h1>
          <p className="text-xs text-[var(--tc-muted)]">Voice notes, view-once photos, calls, polls, and group chats.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setGroupOpen(true)}
            className="tc-btn-ghost px-3 py-2 text-xs font-bold flex items-center gap-1.5"
          >
            <Users className="w-4 h-4 text-[var(--tc-accent)]" /> Create Group
          </button>
          <button
            onClick={() => setNewChatOpen((v) => !v)}
            className="tc-btn-primary px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> New Chat
          </button>
        </div>
      </div>

      {/* Hidden File Inputs */}
      <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleFileAttach(e.target.files[0], 'image')} />
      <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleFileAttach(e.target.files[0], 'video')} />
      <input ref={docInputRef} type="file" accept=".pdf,.txt,.json,.doc,.docx" className="hidden" onChange={(e) => e.target.files?.[0] && handleFileAttach(e.target.files[0], 'document')} />
      <input ref={audioInputRef} type="file" accept="audio/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleFileAttach(e.target.files[0], 'audio')} />
      <input ref={folderInputRef} type="file" multiple className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileAttach(f, 'folder'); }} />
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && handleFileAttach(e.target.files[0], 'image')} />
      <input ref={bgUploadRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleUploadBgImage(e.target.files[0])} />

      {newChatOpen && (
        <div className="tc-card p-4 space-y-2">
          <div className="text-xs font-bold">Start a direct message</div>
          <div className="flex flex-wrap gap-2">
            {members.length === 0 ? (
              <p className="text-xs text-[var(--tc-muted)]">No other members available yet.</p>
            ) : (
              members.map((m) => (
                <button
                  key={m.uid}
                  onClick={() => startDm(m)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--tc-surface-muted)] hover:bg-[var(--tc-accent)] hover:text-[var(--tc-accent-ink)] text-xs font-semibold transition-colors"
                >
                  <Avatar name={m.displayName} photoUrl={m.photoUrl} size={22} />
                  <span>{m.displayName}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Main Split Inbox — full-height WhatsApp-style mobile view switcher + desktop split */}
      <div className="tc-card grid grid-cols-1 md:grid-cols-3 h-[calc(100dvh-11rem)] md:h-[calc(100dvh-8.5rem)] min-h-[460px] overflow-hidden">
        {/* Left Conversation List */}
        <div
          className={`${
            mobileThreadOpen && activeConv ? 'hidden md:flex' : 'flex'
          } border-b md:border-b-0 md:border-r border-[var(--tc-border)] flex-col h-full overflow-hidden`}
        >
          <div className="p-3 space-y-2 border-b border-[var(--tc-border)]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Auto-search chats..."
                className="tc-input w-full pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--tc-surface-muted)]">
              <button
                onClick={() => setFilterTab('all')}
                className={`py-1 rounded-md text-[11px] font-bold ${filterTab === 'all' ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]' : 'text-[var(--tc-muted)]'}`}
              >
                All
              </button>
              <button
                onClick={() => setFilterTab('saved')}
                className={`py-1 rounded-md text-[11px] font-bold ${filterTab === 'saved' ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]' : 'text-[var(--tc-muted)]'}`}
              >
                Saved
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {visibleConvs.length === 0 ? (
              <p className="text-xs text-[var(--tc-muted)] p-6 text-center">No chats found.</p>
            ) : (
              visibleConvs.map((c) => {
                const isActive = c.id === activeConversationId;
                const unread = c.unreadCount || 0;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setActiveConversationId(c.id);
                      setMobileThreadOpen(true);
                    }}
                    className={`w-full flex items-center gap-2.5 text-left p-2.5 rounded-xl transition-colors ${
                      isActive ? 'bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/40' : 'hover:bg-[var(--tc-surface-muted)]'
                    }`}
                  >
                    {c.isGroup ? (
                      c.avatarUrl ? (
                        <img
                          src={safeUrl(c.avatarUrl)}
                          alt={c.title}
                          className="w-10 h-10 rounded-full object-cover border border-[var(--tc-accent)]/40 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center shrink-0">
                          <Users className="w-5 h-5" />
                        </div>
                      )
                    ) : (
                      <Avatar
                        name={c.displayTitle || c.title}
                        photoUrl={c.peer?.photoUrl}
                        vibeScore={c.peer?.vibeScore}
                        isOnline={Boolean(c.peer?.isOnline)}
                        size={40}
                        ring={c.peer ? activeStoryAuthorIds.has(c.peer.uid) : false}
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between items-baseline gap-2">
                        <span className="text-xs font-bold truncate">{c.displayTitle || c.title}</span>
                        <span className="text-[10px] text-[var(--tc-muted)] shrink-0">
                          {formatRelativeTime(c.lastMessageAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        {typingByConv[c.id] ? (
                          <span className="text-[11px] font-semibold text-[var(--tc-accent)] truncate animate-pulse">
                            {c.isGroup ? `${typingByConv[c.id].name} is typing...` : 'typing...'}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--tc-muted)] truncate">
                            {c.lastMessageText || 'Say hello!'}
                          </span>
                        )}
                        {unread > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                            {unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Active Thread */}
        <div
          className={`${
            mobileThreadOpen && activeConv ? 'flex' : 'hidden md:flex'
          } md:col-span-2 flex-col h-full overflow-hidden`}
        >
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-[var(--tc-muted)] gap-2">
              <MessageCircle className="w-9 h-9 text-[var(--tc-accent)] opacity-75" />
              <p className="text-xs">Select a chat or start a new conversation.</p>
            </div>
          ) : (
            <>
              {/* Chat Header with Mobile Back, Avatar, Group Details trigger, Wallpaper, Calls & Save */}
              <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[var(--tc-border)] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setMobileThreadOpen(false)}
                    className="md:hidden p-1.5 -ml-1 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-ink)] shrink-0"
                    aria-label="Back to chats"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePeerHeaderClick(peer)}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                  >
                    {activeConv.isGroup ? (
                      activeConv.avatarUrl ? (
                        <img
                          src={safeUrl(activeConv.avatarUrl)}
                          alt={activeConv.title}
                          className="w-9 h-9 rounded-full object-cover border border-[var(--tc-accent)]/40 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center shrink-0">
                          <Users className="w-4 h-4" />
                        </div>
                      )
                    ) : (
                      <Avatar
                        name={activeConv.displayTitle || activeConv.title}
                        photoUrl={peer?.photoUrl}
                        vibeScore={peer?.vibeScore}
                        isOnline={Boolean(peer?.isOnline)}
                        size={38}
                        ring={peer ? activeStoryAuthorIds.has(peer.uid) : false}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-display font-bold text-sm truncate">
                        <span className="truncate">{activeConv.displayTitle || activeConv.title}</span>
                        {peer && <VibeBadge vibeScore={peer.vibeScore} isVerified={peer.isVerified} size={13} />}
                      </div>
                      <div className="text-[11px] truncate flex items-center gap-1.5">
                        {typingByConv[activeConv.id] ? (
                          <span className="text-[var(--tc-accent)] font-bold animate-pulse">
                            {activeConv.isGroup ? `${typingByConv[activeConv.id].name} is typing...` : 'typing...'}
                          </span>
                        ) : activeConv.isGroup ? (
                          <span className="text-[var(--tc-muted)]">
                            {activeConv.memberIds.length} members · Tap for details
                          </span>
                        ) : peer?.isOnline ? (
                          <span className="text-[var(--tc-accent)] font-semibold">● Active now</span>
                        ) : peer?.lastActiveAt ? (
                          <span className="text-[var(--tc-muted)]">Active {formatRelativeTime(peer.lastActiveAt)}</span>
                        ) : (
                          <span className="text-[var(--tc-muted)]">@{peer?.username || 'chat'}</span>
                        )}
                      </div>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setThemeOpen(true)}
                    className="p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] hover:text-[var(--tc-accent)]"
                    title="Chat background theme & wallpaper"
                  >
                    <Palette className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() =>
                      startCall(
                        'voice',
                        activeConv.displayTitle || activeConv.title,
                        peer?.photoUrl,
                        activeConv.isGroup ? undefined : peer?.uid
                      )
                    }
                    className="p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-accent)]"
                    title="Voice call"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() =>
                      startCall(
                        'video',
                        activeConv.displayTitle || activeConv.title,
                        peer?.photoUrl,
                        activeConv.isGroup ? undefined : peer?.uid
                      )
                    }
                    className="p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-accent)]"
                    title="Video call"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                  <button
                    onClick={toggleSaveConv}
                    className="p-2 rounded-xl hover:bg-[var(--tc-surface-muted)]"
                    title={convSaved ? 'Unsave conversation' : 'Save conversation'}
                  >
                    <Bookmark className={`w-4 h-4 ${convSaved ? 'fill-[var(--tc-accent)] text-[var(--tc-accent)]' : 'text-[var(--tc-muted)]'}`} />
                  </button>
                </div>
              </div>

              {/* Message Stream (supports custom theme gradient or uploaded wallpaper!) */}
              <div
                className="flex-1 overflow-y-auto p-4 space-y-3 bg-cover bg-center relative"
                style={(() => {
                  const cfg = activeConv.bgThemes?.[user?.uid || ''];
                  if (cfg?.imageUrl) {
                    return {
                      backgroundImage: `linear-gradient(rgba(5,6,5,0.58), rgba(5,6,5,0.68)), url("${safeUrl(cfg.imageUrl)}")`,
                    };
                  }
                  const preset = CHAT_THEMES.find((t) => t.id === cfg?.theme);
                  return preset?.style || {};
                })()}
              >
                {(activeConv.messages || []).map((m) => {
                  if (m.type === 'call') {
                    const isVideo = m.meta?.callMode === 'video';
                    const isMissed = m.meta?.callEvent === 'missed' || m.meta?.callEvent === 'declined';
                    return (
                      <div key={m.id} className="flex justify-center py-1">
                        <div
                          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-bold border ${
                            isMissed
                              ? 'bg-red-500/15 border-red-500/35 text-red-300'
                              : 'bg-[var(--tc-surface)]/90 border-[var(--tc-accent)]/35 text-[var(--tc-ink)]'
                          }`}
                        >
                          {isVideo ? (
                            <Video className={`w-3.5 h-3.5 ${isMissed ? 'text-red-400' : 'text-[var(--tc-accent)]'}`} />
                          ) : (
                            <Phone className={`w-3.5 h-3.5 ${isMissed ? 'text-red-400' : 'text-[var(--tc-accent)]'}`} />
                          )}
                          <span>{m.text}</span>
                          <span className="text-[9px] text-[var(--tc-muted)] font-medium">
                            {formatRelativeTime(m.createdAt)}
                          </span>
                        </div>
                      </div>
                    );
                  }
                  const mine = m.senderId === user?.uid;
                  // Respect reader's Read Receipts privacy preference via seenBy (fallback to readBy only if undefined)
                  const seenList = Array.isArray(m.seenBy)
                    ? m.seenBy
                    : (m.readBy || []).filter((id) => id !== user?.uid);
                  const seen = mine && seenList.length > 0;
                  const saved = (m.savedBy || []).includes(user?.uid || '');
                  const usedViews = Number((m.viewsBy || {})[user?.uid || ''] || 0);
                  const locked = !mine && !!m.viewLimit && usedViews >= m.viewLimit;

                  return (
                    <div
                      key={m.id}
                      id={`msg-${m.id}`}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'} group transition-colors rounded-xl ${
                        highlightedMsgId === m.id ? 'bg-[var(--tc-accent)]/15 p-1 -m-1' : ''
                      }`}
                    >
                      <div className={`flex items-end gap-1.5 max-w-[88%] ${mine ? 'flex-row-reverse' : ''}`}>
                        {!mine && (
                          <Avatar name={m.senderName} photoUrl={m.senderPhotoUrl} size={24} className="mb-1" />
                        )}
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-xs space-y-1.5 ${
                            mine
                              ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] font-medium'
                              : 'bg-[var(--tc-surface-muted)] text-[var(--tc-ink)]'
                          }`}
                        >
                          {activeConv.isGroup && !mine && (
                            <div className="text-[10px] font-bold opacity-75">{m.senderName}</div>
                          )}

                          {/* Forwarded label */}
                          {m.forwardedFrom && (
                            <div className="flex items-center gap-1 text-[10px] italic opacity-75">
                              <Forward className="w-3 h-3" /> Forwarded from {m.forwardedFrom}
                            </div>
                          )}

                          {/* Quoted Reply Block */}
                          {m.replyTo && (
                            <button
                              type="button"
                              onClick={() => jumpToMessage(m.replyTo!.id)}
                              className="w-full text-left rounded-xl px-2.5 py-1.5 bg-black/20 border-l-2 border-current text-[11px] space-y-0.5 hover:bg-black/30"
                            >
                              <div className="font-bold opacity-90">{m.replyTo.senderName}</div>
                              <div className="truncate opacity-75">{m.replyTo.text || `[${m.replyTo.type || 'attachment'}]`}</div>
                            </button>
                          )}

                          {/* Story Reply Card */}
                          {m.storyReply && (
                            <div className="rounded-xl p-2 bg-black/20 border-l-2 border-current text-[11px] space-y-1">
                              <div className="font-bold opacity-80">Replied to Daily Drop</div>
                              {m.storyReply.mediaUrl && (
                                <img src={safeUrl(m.storyReply.mediaUrl)} alt="" className="w-20 h-24 object-cover rounded-lg" />
                              )}
                              {m.storyReply.caption && <div className="truncate opacity-80">{m.storyReply.caption}</div>}
                            </div>
                          )}

                          {/* Shared Post Card */}
                          {m.postShare && (
                            <div className="rounded-xl p-2 bg-black/20 space-y-1 max-w-[210px]">
                              <div className="text-[10px] font-bold">@{m.postShare.authorUsername}</div>
                              {m.postShare.mediaUrl && (
                                <img src={safeUrl(m.postShare.mediaUrl)} alt="" className="w-full h-28 object-cover rounded-lg" />
                              )}
                            </div>
                          )}

                          {/* View-Once / View-Twice Protected Media */}
                          {(m.type === 'image' || m.type === 'video') && m.mediaUrl && m.viewLimit ? (
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => openViewOnceMedia(m)}
                              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-black/20 text-xs font-bold disabled:opacity-60"
                            >
                              {locked ? <Lock className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              <span>
                                {locked
                                  ? 'Opened'
                                  : `View ${m.viewLimit === 1 ? 'once' : 'twice'} ${m.type} (${m.viewLimit - usedViews} left)`}
                              </span>
                            </button>
                          ) : m.type === 'image' && safeUrl(m.mediaUrl) ? (
                            <div className="relative group/img">
                              <img src={safeUrl(m.mediaUrl)} alt={m.fileName || 'Shared image'} className="max-w-[240px] rounded-xl object-cover" />
                              <a
                                href={safeUrl(m.mediaUrl)}
                                download={m.fileName || `teenconn-${m.id}.jpg`}
                                className="absolute bottom-2 right-2 p-1.5 rounded-full bg-black/75 hover:bg-black text-white opacity-90 hover:opacity-100 transition shadow-lg"
                                title="Save image"
                                aria-label="Save image"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          ) : m.type === 'video' && safeUrl(m.mediaUrl) ? (
                            <video src={safeUrl(m.mediaUrl)} controls className="max-w-[240px] rounded-xl" />
                          ) : (m.type === 'voice' || m.type === 'audio') && safeUrl(m.mediaUrl) ? (
                            <audio src={safeUrl(m.mediaUrl)} controls className="w-52 h-8" />
                          ) : (m.type === 'document' || m.type === 'file' || m.type === 'folder') && safeUrl(m.mediaUrl) ? (
                            <a href={safeUrl(m.mediaUrl)} download className="flex items-center gap-2 underline font-semibold">
                              <FileText className="w-4 h-4 shrink-0" />
                              <span className="truncate max-w-[180px]">{m.fileName || 'Attachment'}</span>
                            </a>
                          ) : null}

                          {/* Sticker */}
                          {m.type === 'sticker' && (
                            <div className="font-display font-extrabold text-lg px-2 py-1">{m.text}</div>
                          )}

                          {/* Poll */}
                          {m.poll && (
                            <div className="space-y-1.5 min-w-[190px]">
                              <div className="font-bold text-xs">{m.poll.question}</div>
                              {m.poll.options.map((opt, idx) => {
                                const votes = Object.values(m.poll!.votes || {}).filter((v) => v === idx).length;
                                const picked = m.poll!.votes?.[user?.uid || ''] === idx;
                                return (
                                  <button
                                    key={idx}
                                    onClick={() => handlePollVote(m.id, idx)}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] border ${
                                      picked ? 'bg-black/25 border-current font-bold' : 'bg-black/10 border-transparent'
                                    }`}
                                  >
                                    <span>{opt}</span>
                                    <span>{votes}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Event / Contact Card */}
                          {m.meta?.eventTitle && (
                            <div className="flex items-center gap-2 font-semibold">
                              <Calendar className="w-4 h-4 shrink-0" />
                              <span>{m.meta.eventTitle} · {m.meta.eventDate}</span>
                            </div>
                          )}
                          {m.meta?.contactName && (
                            <div className="flex items-center gap-2 font-semibold">
                              <Contact className="w-4 h-4 shrink-0" />
                              <span>{m.meta.contactName} (@{m.meta.contactUsername})</span>
                            </div>
                          )}

                          {m.type !== 'sticker' && m.text && (
                            <div className="whitespace-pre-wrap break-words">{m.text}</div>
                          )}

                          <div className="flex items-center justify-end gap-1.5 text-[9px] opacity-75">
                            {m.editedAt && <span className="italic">edited</span>}
                            <span>{formatRelativeTime(m.createdAt)}</span>
                            {mine &&
                              (seen ? (
                                <span className="inline-flex items-center gap-0.5 font-bold">
                                  <CheckCheck className="w-3 h-3" /> Seen
                                </span>
                              ) : (
                                <Check className="w-3 h-3" />
                              ))}
                          </div>

                          {m.reactions && Object.keys(m.reactions).length > 0 && (
                            <div className={`flex flex-wrap gap-1 pt-1 ${mine ? 'justify-end' : 'justify-start'}`}>
                              {Object.entries(m.reactions).map(([emoji, uids]) => {
                                if (!Array.isArray(uids) || uids.length === 0) return null;
                                const reacted = uids.includes(user?.uid || '');
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleReactMessage(m.id, emoji);
                                    }}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold border transition ${
                                      reacted
                                        ? 'bg-black/30 border-white/40 text-white'
                                        : 'bg-black/15 border-transparent hover:border-white/25'
                                    }`}
                                  >
                                    <span>{emoji}</span>
                                    <span>{uids.length}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Reply icon + Triple-dot Actions Menu (opens unclipped fixed/bottom-sheet popover) */}
                        <div className="relative flex items-center gap-0.5 shrink-0 mb-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(null);
                              setReplyingTo({
                                id: m.id,
                                senderName: mine ? 'You' : m.senderName,
                                text: m.text || (m.fileName ? m.fileName : `[${m.type || 'attachment'}]`),
                                type: m.type,
                              });
                              composerInputRef.current?.focus();
                            }}
                            className="p-1.5 rounded-lg text-[var(--tc-muted)] hover:text-[var(--tc-accent)] hover:bg-[var(--tc-surface-muted)] transition-colors"
                            title="Reply"
                            aria-label="Reply to message"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const menuW = 216;
                              const menuH = 260;
                              const left = Math.max(
                                12,
                                Math.min(
                                  window.innerWidth - menuW - 12,
                                  mine ? rect.right - menuW : rect.left
                                )
                              );
                              const top = Math.max(
                                12,
                                rect.top - menuH < 12
                                  ? Math.min(window.innerHeight - menuH - 12, rect.bottom + 6)
                                  : rect.top - menuH - 6
                              );
                              setMsgMenuState((prev) =>
                                prev?.msg.id === m.id ? null : { msg: m, top, left, mine }
                              );
                            }}
                            className="p-1.5 rounded-lg text-[var(--tc-muted)] hover:text-[var(--tc-accent)] hover:bg-[var(--tc-surface-muted)] transition-colors"
                            title="More actions"
                            aria-label="Message actions"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {typingByConv[activeConv.id] && (
                  <div className="flex items-center gap-2 px-1 py-1 text-[11px] text-[var(--tc-accent)] font-semibold">
                    <span className="inline-flex gap-1 px-3 py-1.5 rounded-2xl bg-[var(--tc-surface-muted)]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--tc-accent)] animate-bounce" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--tc-accent)] animate-bounce [animation-delay:120ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--tc-accent)] animate-bounce [animation-delay:240ms]" />
                    </span>
                    <span>{typingByConv[activeConv.id].name} is typing...</span>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* @Mention Suggestions */}
              {mentionSuggestions.length > 0 && (
                <div className="px-3 py-1.5 border-t border-[var(--tc-border)] bg-[var(--tc-surface-muted)] flex gap-1.5 overflow-x-auto">
                  {mentionSuggestions.map((u) => (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => setText((prev) => prev.replace(/@([a-zA-Z0-9_]*)$/, `@${u.username} `))}
                      className="px-2.5 py-1 rounded-full bg-[var(--tc-surface)] text-[11px] font-semibold whitespace-nowrap"
                    >
                      @{u.username}
                    </button>
                  ))}
                </div>
              )}

              {/* Emoji Popover with Close Button */}
              {emojiOpen && (
                <div className="p-2.5 border-t border-[var(--tc-border)] bg-[var(--tc-surface-muted)] space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[var(--tc-muted)] px-1">
                    <span>Emojis ({EMOJIS.length})</span>
                    <button
                      type="button"
                      onClick={() => setEmojiOpen(false)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--tc-surface)] hover:text-[var(--tc-accent)]"
                      aria-label="Close emoji picker"
                    >
                      <X className="w-3.5 h-3.5" /> Close
                    </button>
                  </div>
                  <div className="grid grid-cols-8 sm:grid-cols-10 gap-1 max-h-40 overflow-y-auto">
                    {EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setText((prev) => prev + em)}
                        className="text-lg hover:scale-125 transition-transform p-1"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Attach Menu with Close Button (All 11 options + Optional View Once / Twice) */}
              {attachOpen && (
                <div className="p-3 border-t border-[var(--tc-border)] bg-[var(--tc-surface-muted)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
                    <span className="font-bold text-[var(--tc-muted)]">Photo/Video privacy:</span>
                    <div className="flex items-center gap-1">
                      {([0, 1, 2] as const).map((vl) => (
                        <button
                          key={vl}
                          type="button"
                          onClick={() => setViewLimit(vl)}
                          className={`px-2.5 py-0.5 rounded-full font-bold ${
                            viewLimit === vl ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]' : 'bg-[var(--tc-surface)] text-[var(--tc-muted)]'
                          }`}
                        >
                          {vl === 0 ? 'Normal' : `View ${vl}x`}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setAttachOpen(false)}
                        className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--tc-surface)] hover:text-[var(--tc-accent)] font-bold"
                        aria-label="Close attach menu"
                      >
                        <X className="w-3.5 h-3.5" /> Close
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 text-[10px] font-semibold">
                    {[
                      { label: 'Image', icon: ImageIcon, act: () => imageInputRef.current?.click() },
                      { label: 'Video', icon: Video, act: () => videoInputRef.current?.click() },
                      { label: 'Camera', icon: Camera, act: () => cameraInputRef.current?.click() },
                      { label: 'Document', icon: FileText, act: () => docInputRef.current?.click() },
                      { label: 'File', icon: Paperclip, act: () => docInputRef.current?.click() },
                      { label: 'Folder', icon: Folder, act: () => folderInputRef.current?.click() },
                      { label: 'Audio', icon: Music2, act: () => audioInputRef.current?.click() },
                      { label: 'Poll', icon: BarChart2, act: () => { setAttachOpen(false); setPollOpen(true); } },
                      { label: 'Sticker', icon: Sparkles, act: () => { setAttachOpen(false); setStickerOpen(true); } },
                      { label: 'Event', icon: Calendar, act: () => { setAttachOpen(false); setEventOpen(true); } },
                      { label: 'Contact', icon: Contact, act: () => { setAttachOpen(false); setContactOpen(true); } },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={item.act}
                          className="flex flex-col items-center gap-1 p-2 rounded-xl bg-[var(--tc-surface)] hover:border-[var(--tc-accent)] border border-[var(--tc-border)]"
                        >
                          <Icon className="w-4 h-4 text-[var(--tc-accent)]" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Replying / Editing Banner above Composer */}
              {(replyingTo || editingMsg) && (
                <div className="px-3 py-2 border-t border-[var(--tc-border)] bg-[var(--tc-surface-muted)] flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2 border-l-2 border-[var(--tc-accent)] pl-2.5">
                    {editingMsg ? (
                      <Pencil className="w-3.5 h-3.5 text-[var(--tc-accent)] shrink-0" />
                    ) : (
                      <Reply className="w-3.5 h-3.5 text-[var(--tc-accent)] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-[10px] text-[var(--tc-accent)]">
                        {editingMsg ? 'Editing message' : `Replying to ${replyingTo?.senderName}`}
                      </div>
                      <div className="text-[11px] text-[var(--tc-muted)] truncate">
                        {editingMsg ? editingMsg.text : replyingTo?.text}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingTo(null);
                      if (editingMsg) {
                        setEditingMsg(null);
                        setText('');
                      }
                    }}
                    className="p-1 rounded-lg hover:bg-[var(--tc-surface)] text-[var(--tc-muted)]"
                    aria-label="Cancel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Composer Bar */}
              <form onSubmit={handleSendText} className="p-3 border-t border-[var(--tc-border)] flex items-center gap-1.5">
                {recording ? (
                  <div className="flex-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-500/15 border border-red-500/40 text-xs">
                    <div className="flex items-center gap-2 font-bold text-red-400">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                      <span>Recording {formatSecs(recordSeconds)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={cancelVoiceRecord}
                        className="p-1.5 rounded-lg bg-[var(--tc-surface)] text-[var(--tc-muted)] hover:text-red-400"
                        title="Cancel recording"
                        aria-label="Cancel recording"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={stopVoiceRecord}
                        className="px-3 py-1.5 rounded-lg bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] font-extrabold flex items-center gap-1"
                        title="Stop and send voice note"
                        aria-label="Stop and send voice note"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" /> Send
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEmojiOpen((v) => !v);
                        setAttachOpen(false);
                      }}
                      className="p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] hover:text-[var(--tc-accent)]"
                      aria-label="Emoji"
                    >
                      <Smile className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachOpen((v) => !v);
                        setEmojiOpen(false);
                      }}
                      className="p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] hover:text-[var(--tc-accent)]"
                      aria-label="Attach"
                    >
                      <Paperclip className="w-5 h-5" />
                    </button>
                    <input
                      ref={composerInputRef}
                      type="text"
                      value={text}
                      onChange={(e) => {
                        const val = e.target.value;
                        setText(val);
                        if (activeConv) {
                          sendTyping(activeConv.id, val.trim().length > 0);
                          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                          typingTimeoutRef.current = setTimeout(() => {
                            sendTyping(activeConv.id, false);
                          }, 2500);
                        }
                      }}
                      placeholder={editingMsg ? 'Edit your message...' : 'Message or @mention...'}
                      className="tc-input flex-1 px-3.5 py-2 text-xs"
                    />
                    {text.trim() ? (
                      <button type="submit" className="tc-btn-primary p-2.5" aria-label={editingMsg ? 'Save edit' : 'Send'}>
                        {editingMsg ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={startVoiceRecord}
                        className="tc-btn-primary p-2.5"
                        aria-label="Record voice note"
                      >
                        <Mic className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}
              </form>
            </>
          )}
        </div>
      </div>

      {/* Create Group Modal */}
      {groupOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleCreateGroup} className="tc-card w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Create Group Chat</h3>
              <button type="button" onClick={() => setGroupOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <input
              type="text"
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Group name..."
              className="tc-input w-full px-3.5 py-2 text-xs"
              required
            />
            <div className="max-h-48 overflow-y-auto space-y-1.5">
              {members.map((m) => {
                const picked = groupSelected.includes(m.uid);
                return (
                  <label key={m.uid} className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={picked}
                      onChange={() =>
                        setGroupSelected((prev) =>
                          picked ? prev.filter((id) => id !== m.uid) : [...prev, m.uid]
                        )
                      }
                      className="accent-[var(--tc-accent)]"
                    />
                    <Avatar name={m.displayName} photoUrl={m.photoUrl} size={28} />
                    <span className="font-semibold">{m.displayName}</span>
                    <span className="text-[var(--tc-muted)]">@{m.username}</span>
                  </label>
                );
              })}
            </div>
            <button type="submit" className="tc-btn-primary w-full py-2.5 text-xs font-bold">
              Create Group ({groupSelected.length} selected)
            </button>
          </form>
        </div>
      )}

      {/* Sticker Picker */}
      {stickerOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="tc-card w-full max-w-sm p-4 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-display font-bold text-sm">Send Sticker</h3>
              <button onClick={() => setStickerOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {STICKERS.map((st) => (
                <button
                  key={st}
                  onClick={() => {
                    sendPayload({ type: 'sticker', text: st });
                    setStickerOpen(false);
                  }}
                  className="py-3 rounded-xl bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] font-display font-extrabold text-sm hover:scale-105 transition-transform"
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Poll Modal */}
      {pollOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanOpts = pollOpts.map((o) => o.trim()).filter(Boolean);
              if (!pollQ.trim() || cleanOpts.length < 2) return;
              sendPayload({ type: 'poll', poll: { question: pollQ.trim(), options: cleanOpts, votes: {} }, text: '' });
              setPollQ('');
              setPollOpts(['', '']);
              setPollOpen(false);
            }}
            className="tc-card w-full max-w-sm p-5 space-y-3"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-display font-bold text-sm">Create Chat Poll</h3>
              <button type="button" onClick={() => setPollOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <input value={pollQ} onChange={(e) => setPollQ(e.target.value)} placeholder="Ask a question..." className="tc-input w-full px-3 py-2 text-xs" required />
            {pollOpts.map((o, i) => (
              <input
                key={i}
                value={o}
                onChange={(e) => setPollOpts((prev) => prev.map((x, idx) => (idx === i ? e.target.value : x)))}
                placeholder={`Option ${i + 1}`}
                className="tc-input w-full px-3 py-2 text-xs"
                required={i < 2}
              />
            ))}
            <button type="submit" className="tc-btn-primary w-full py-2 text-xs font-bold">Send Poll</button>
          </form>
        </div>
      )}

      {/* Event Modal */}
      {eventOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPayload({ type: 'event', text: '', meta: { eventTitle, eventDate } });
              setEventTitle('');
              setEventDate('');
              setEventOpen(false);
            }}
            className="tc-card w-full max-w-sm p-5 space-y-3"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-display font-bold text-sm">Share Event</h3>
              <button type="button" onClick={() => setEventOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <input value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} placeholder="Event name" className="tc-input w-full px-3 py-2 text-xs" required />
            <input type="datetime-local" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="tc-input w-full px-3 py-2 text-xs" required />
            <button type="submit" className="tc-btn-primary w-full py-2 text-xs font-bold">Send Event</button>
          </form>
        </div>
      )}

      {/* Contact Share Modal */}
      {contactOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="tc-card w-full max-w-sm p-4 space-y-2">
            <div className="flex justify-between items-center mb-1">
              <h3 className="font-display font-bold text-sm">Share a Contact</h3>
              <button onClick={() => setContactOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1">
              {members.map((m) => (
                <button
                  key={m.uid}
                  onClick={() => {
                    sendPayload({
                      type: 'contact',
                      text: '',
                      meta: { contactName: m.displayName, contactUsername: m.username, contactUid: m.uid },
                    });
                    setContactOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-xs text-left"
                >
                  <Avatar name={m.displayName} photoUrl={m.photoUrl} size={28} />
                  <div>
                    <div className="font-bold">{m.displayName}</div>
                    <div className="text-[var(--tc-muted)]">@{m.username}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* View-Once / View-Twice Media Viewer Modal */}
      {viewingMedia && (
        <div className="fixed inset-0 z-[95] bg-black/95 flex items-center justify-center p-4">
          <button
            onClick={() => setViewingMedia(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white"
          >
            <X className="w-5 h-5" />
          </button>
          {viewingMedia.type === 'video' ? (
            <video src={safeUrl(viewingMedia.mediaUrl)} controls autoPlay className="max-h-[85vh] max-w-full rounded-2xl" />
          ) : (
            <img src={safeUrl(viewingMedia.mediaUrl)} alt="" className="max-h-[85vh] max-w-full rounded-2xl object-contain" />
          )}
        </div>
      )}

      {/* Forward Message Picker Modal */}
      {forwardingMsg && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setForwardingMsg(null)}
        >
          <div className="tc-card w-full max-w-sm p-4 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                <Forward className="w-4 h-4 text-[var(--tc-accent)]" /> Forward message to...
              </h3>
              <button type="button" onClick={() => setForwardingMsg(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2 rounded-lg bg-[var(--tc-surface-muted)] text-[11px] text-[var(--tc-muted)] truncate">
              {forwardingMsg.text || forwardingMsg.fileName || `[${forwardingMsg.type || 'attachment'}]`}
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1">
              {conversations.length === 0 ? (
                <p className="text-xs text-[var(--tc-muted)] py-4 text-center">No chats available.</p>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleForwardTo(c)}
                    className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-xs text-left"
                  >
                    {c.isGroup ? (
                      <div className="w-8 h-8 rounded-full bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                    ) : (
                      <Avatar name={c.displayTitle || c.title} photoUrl={c.peer?.photoUrl} size={32} />
                    )}
                    <span className="font-semibold truncate flex-1">{c.displayTitle || c.title}</span>
                    <Forward className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}



      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete message?"
        description="This message will be permanently removed from the conversation."
        confirmLabel="Delete"
        onConfirm={handleDeleteMsgConfirmed}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Chat Background Theme / Custom Wallpaper Modal */}
      {themeOpen && activeConv && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setThemeOpen(false)}
        >
          <div className="tc-card w-full max-w-sm p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Chat Wallpaper & Theme</h3>
              <button type="button" onClick={() => setThemeOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {CHAT_THEMES.map((th) => (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => selectThemeOrPromptScope(th.id, '')}
                  className="h-14 rounded-xl border border-[var(--tc-border)] hover:border-[var(--tc-accent)] flex items-end p-2 text-[11px] font-bold text-white"
                  style={th.id === 'default' ? { background: 'var(--tc-surface-muted)' } : th.style}
                >
                  {th.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => bgUploadRef.current?.click()}
              className="tc-btn-primary w-full py-2.5 text-xs font-extrabold flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4" /> Upload custom background image
            </button>
          </div>
        </div>
      )}

      {/* Group Wallpaper Scope Prompt */}
      {pendingThemeChoice && activeConv?.isGroup && (
        <div
          className="fixed inset-0 z-[98] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingThemeChoice(null)}
        >
          <div
            className="tc-card w-full max-w-sm p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display font-extrabold text-base">Who should see this wallpaper change?</h3>
            <p className="text-xs text-[var(--tc-muted)]">
              Apply this wallpaper only to your view or share it across the entire group.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  const choice = pendingThemeChoice;
                  setPendingThemeChoice(null);
                  void applyChatTheme(choice.theme, choice.imageUrl, 'me');
                }}
                className="w-full text-left rounded-2xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] p-3.5 hover:border-[var(--tc-accent)] transition"
              >
                <div className="text-xs font-extrabold">Only me</div>
                <div className="text-[11px] text-[var(--tc-muted)] mt-0.5">Other members keep their current wallpaper.</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  const choice = pendingThemeChoice;
                  setPendingThemeChoice(null);
                  void applyChatTheme(choice.theme, choice.imageUrl, 'everyone');
                }}
                className="w-full text-left rounded-2xl border border-[var(--tc-accent)]/45 bg-[var(--tc-accent-soft)] p-3.5 hover:brightness-105 transition"
              >
                <div className="text-xs font-extrabold text-[var(--tc-accent)]">Everyone in this group</div>
                <div className="text-[11px] text-zinc-300 mt-0.5">Updates the wallpaper for all {activeConv.memberIds.length} members in real time.</div>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPendingThemeChoice(null)}
              className="w-full py-2 text-xs font-bold text-[var(--tc-muted)]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Unclipped Message Action Menu — fixed popover on desktop, bottom sheet on mobile */}
      {msgMenuState && (
        <div
          className="fixed inset-0 z-[110] bg-black/45 md:bg-transparent flex items-end md:block"
          onClick={() => setMsgMenuState(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:w-[210px] md:fixed rounded-t-3xl md:rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-border)] shadow-2xl p-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-2 text-xs font-semibold space-y-1"
            style={
              typeof window !== 'undefined' && window.innerWidth >= 768
                ? { top: msgMenuState.top, left: msgMenuState.left }
                : undefined
            }
          >
            {/* Quick Emoji Reaction Row */}
            <div className="flex items-center justify-between gap-1 px-2 py-1.5 border-b border-[var(--tc-border)]">
              {['❤️', '😂', '👍', '🔥', '😮', '😢'].map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    const id = msgMenuState.msg.id;
                    setMsgMenuState(null);
                    void handleReactMessage(id, em);
                  }}
                  className="w-8 h-8 rounded-full hover:bg-[var(--tc-surface-muted)] flex items-center justify-center text-base transition active:scale-90"
                  aria-label={`React with ${em}`}
                >
                  {em}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const m = msgMenuState.msg;
                const mine = msgMenuState.mine;
                setMsgMenuState(null);
                setEditingMsg(null);
                setReplyingTo({
                  id: m.id,
                  senderName: mine ? 'You' : m.senderName,
                  text: m.text || (m.fileName ? m.fileName : `[${m.type || 'attachment'}]`),
                  type: m.type,
                });
                composerInputRef.current?.focus();
              }}
              className="w-full px-3 py-2.5 md:py-2 rounded-xl flex items-center gap-2.5 hover:bg-[var(--tc-surface-muted)] text-left"
            >
              <Reply className="w-4 h-4 text-[var(--tc-accent)]" /> Reply
            </button>
            <button
              type="button"
              onClick={() => {
                const m = msgMenuState.msg;
                setMsgMenuState(null);
                setForwardingMsg(m);
              }}
              className="w-full px-3 py-2.5 md:py-2 rounded-xl flex items-center gap-2.5 hover:bg-[var(--tc-surface-muted)] text-left"
            >
              <Forward className="w-4 h-4 text-[var(--tc-accent)]" /> Forward
            </button>
            {msgMenuState.msg.text && (
              <button
                type="button"
                onClick={() => {
                  const t = msgMenuState.msg.text || '';
                  setMsgMenuState(null);
                  navigator.clipboard?.writeText(t).then(
                    () => showToast('Message copied!', 'success'),
                    () => showToast('Could not copy text.', 'error')
                  );
                }}
                className="w-full px-3 py-2.5 md:py-2 rounded-xl flex items-center gap-2.5 hover:bg-[var(--tc-surface-muted)] text-left"
              >
                <Copy className="w-4 h-4 text-[var(--tc-muted)]" /> Copy text
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const id = msgMenuState.msg.id;
                setMsgMenuState(null);
                void toggleSaveMsg(id);
              }}
              className="w-full px-3 py-2.5 md:py-2 rounded-xl flex items-center gap-2.5 hover:bg-[var(--tc-surface-muted)] text-left"
            >
              <Bookmark
                className={`w-4 h-4 ${
                  (msgMenuState.msg.savedBy || []).includes(user?.uid || '')
                    ? 'fill-[var(--tc-accent)] text-[var(--tc-accent)]'
                    : 'text-[var(--tc-muted)]'
                }`}
              />
              {(msgMenuState.msg.savedBy || []).includes(user?.uid || '') ? 'Unsave' : 'Save'}
            </button>
            {msgMenuState.mine && (!msgMenuState.msg.type || msgMenuState.msg.type === 'text') && (
              <button
                type="button"
                onClick={() => {
                  const m = msgMenuState.msg;
                  setMsgMenuState(null);
                  setReplyingTo(null);
                  setEditingMsg(m);
                  setText(m.text || '');
                  composerInputRef.current?.focus();
                }}
                className="w-full px-3 py-2.5 md:py-2 rounded-xl flex items-center gap-2.5 hover:bg-[var(--tc-surface-muted)] text-left"
              >
                <Pencil className="w-4 h-4 text-[var(--tc-accent)]" /> Edit
              </button>
            )}
            {msgMenuState.mine && (
              <button
                type="button"
                onClick={() => {
                  const id = msgMenuState.msg.id;
                  setMsgMenuState(null);
                  setDeleteTarget(id);
                }}
                className="w-full px-3 py-2.5 md:py-2 rounded-xl flex items-center gap-2.5 hover:bg-red-500/15 text-red-400 text-left"
              >
                <Trash2 className="w-4 h-4" /> Delete
              </button>
            )}
          </div>
        </div>
      )}

      {/* Group Details Modal */}
      {groupDetailsOpen && activeConv?.isGroup && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setGroupDetailsOpen(false)}
        >
          <div
            className="tc-card w-full max-w-md max-h-[88dvh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-base">Group Details</h3>
              <button type="button" onClick={() => setGroupDetailsOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Group Photo */}
            <div className="flex flex-col items-center gap-2.5">
              <div className="relative">
                {activeConv.avatarUrl ? (
                  <img
                    src={safeUrl(activeConv.avatarUrl)}
                    alt={activeConv.title}
                    className="w-20 h-20 rounded-full object-cover border-2 border-[var(--tc-accent)]"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center border-2 border-[var(--tc-accent)]/40">
                    <Users className="w-8 h-8" />
                  </div>
                )}
                <button
                  type="button"
                  disabled={groupSaving}
                  onClick={() => groupPhotoInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shadow-lg"
                  title="Change group photo"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <input
                  ref={groupPhotoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadGroupPhoto(f);
                    e.target.value = '';
                  }}
                />
              </div>
              <div className="text-[11px] text-[var(--tc-muted)]">
                {activeConv.memberIds.length} member{activeConv.memberIds.length === 1 ? '' : 's'}
              </div>
            </div>

            {/* Rename Group (Any member can update!) */}
            <form onSubmit={handleRenameGroup} className="flex items-center gap-2">
              <input
                type="text"
                value={groupEditTitle}
                onChange={(e) => setGroupEditTitle(e.target.value)}
                placeholder="Group name..."
                maxLength={80}
                className="tc-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={groupSaving || !groupEditTitle.trim()}
                className="tc-btn-primary px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                Save
              </button>
            </form>

            {/* Members + Add Members */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">
                  Members
                </span>
                <button
                  type="button"
                  onClick={() => setGroupAddOpen((v) => !v)}
                  className="text-[11px] font-bold text-[var(--tc-accent)] flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add members
                </button>
              </div>

              {groupAddOpen && (
                <div className="rounded-2xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] p-3 space-y-2">
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {members
                      .filter((m) => !activeConv.memberIds.includes(m.uid))
                      .map((m) => {
                        const checked = groupAddSelected.includes(m.uid);
                        return (
                          <label
                            key={m.uid}
                            className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-[var(--tc-surface)] cursor-pointer text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setGroupAddSelected((prev) =>
                                  checked ? prev.filter((id) => id !== m.uid) : [...prev, m.uid]
                                )
                              }
                              className="accent-[var(--tc-accent)]"
                            />
                            <Avatar name={m.displayName} photoUrl={m.photoUrl} size={24} />
                            <span className="truncate font-semibold">{m.displayName}</span>
                          </label>
                        );
                      })}
                    {members.filter((m) => !activeConv.memberIds.includes(m.uid)).length === 0 && (
                      <p className="text-[11px] text-[var(--tc-muted)] text-center py-2">
                        Everyone is already in this group.
                      </p>
                    )}
                  </div>
                  {groupAddSelected.length > 0 && (
                    <button
                      type="button"
                      disabled={groupSaving}
                      onClick={handleAddGroupMembers}
                      className="tc-btn-primary w-full py-2 text-xs font-bold"
                    >
                      Add {groupAddSelected.length} selected
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-1 max-h-48 overflow-y-auto">
                {(activeConv.memberProfiles || []).map((mp) => {
                  const isCreator = mp.uid === activeConv.creatorId;
                  const isGroupAdmin = (activeConv.adminIds || []).includes(mp.uid);
                  return (
                    <button
                      key={mp.uid}
                      type="button"
                      onClick={() => {
                        setGroupDetailsOpen(false);
                        openUserProfile(mp.uid);
                      }}
                      className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--tc-surface-muted)] text-left text-xs"
                    >
                      <Avatar name={mp.displayName} photoUrl={mp.photoUrl} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold truncate">{mp.displayName}</div>
                        <div className="text-[11px] text-[var(--tc-muted)] truncate">@{mp.username}</div>
                      </div>
                      {(isCreator || isGroupAdmin) && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]">
                          {isCreator ? 'Creator' : 'Admin'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Wallpaper / Leave / Delete Actions */}
            <div className="space-y-2 pt-2 border-t border-[var(--tc-border)]">
              <button
                type="button"
                onClick={() => {
                  setGroupDetailsOpen(false);
                  setThemeOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[var(--tc-surface-muted)] hover:bg-[var(--tc-accent-soft)] text-xs font-bold"
              >
                <Palette className="w-4 h-4 text-[var(--tc-accent)]" /> Change group wallpaper
              </button>
              <button
                type="button"
                onClick={() => setGroupLeaveConfirm(true)}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-300 text-xs font-bold"
              >
                <LogOut className="w-4 h-4" /> Leave group
              </button>
              {(activeConv.creatorId === user?.uid ||
                (activeConv.adminIds || []).includes(user?.uid || '') ||
                user?.role === 'super_admin' ||
                user?.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => setGroupDeleteConfirm(true)}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-red-500/35 bg-red-500/10 text-red-400 text-xs font-bold"
                >
                  <Trash2 className="w-4 h-4" /> Delete group for everyone
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={groupLeaveConfirm}
        title="Leave this group?"
        description="You will stop receiving messages from this group unless another member adds you back."
        confirmLabel="Leave group"
        onConfirm={handleLeaveGroup}
        onCancel={() => setGroupLeaveConfirm(false)}
      />

      <ConfirmModal
        open={groupDeleteConfirm}
        title="Delete group for everyone?"
        description="This permanently deletes this group and all its messages for every member. This action cannot be undone."
        confirmLabel="Delete group"
        onConfirm={handleDeleteGroup}
        onCancel={() => setGroupDeleteConfirm(false)}
      />

      {/* One-time Remembered Microphone Permission Prompt */}
      {micPromptOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setMicPromptOpen(false)}
        >
          <div className="tc-card w-full max-w-xs p-5 space-y-3 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] flex items-center justify-center">
              <Mic className="w-6 h-6" />
            </div>
            <h3 className="font-display font-bold text-base">Allow Microphone?</h3>
            <p className="text-xs text-[var(--tc-muted)]">
              Grant access once to record voice notes in Messages. teenConn will remember your choice.
            </p>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setMicPromptOpen(false)}
                className="tc-btn-ghost flex-1 py-2 text-xs font-bold"
              >
                Not now
              </button>
              <button
                onClick={async () => {
                  setMicPromptOpen(false);
                  await beginActualRecording();
                }}
                className="tc-btn-primary flex-1 py-2 text-xs font-extrabold"
              >
                Allow once
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Peer Profile vs Story Choice Modal */}
      {peerChoiceOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPeerChoiceOpen(null)}
        >
          <div className="tc-card w-full max-w-xs p-4 space-y-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs font-bold text-center text-[var(--tc-muted)]">
              @{peerChoiceOpen.username} has an active Daily Drop
            </div>
            <button
              onClick={() => {
                const uid = peerChoiceOpen.uid;
                setPeerChoiceOpen(null);
                openStoryModalForUser(uid);
              }}
              className="tc-btn-primary w-full py-2.5 text-xs font-extrabold"
            >
              View Daily Drop
            </button>
            <button
              onClick={() => {
                const uid = peerChoiceOpen.uid;
                setPeerChoiceOpen(null);
                openUserProfile(uid);
              }}
              className="tc-btn-ghost w-full py-2.5 text-xs font-bold"
            >
              View Profile
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
