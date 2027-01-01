import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneIncoming, PhoneOff, SwitchCamera, Video, VideoOff } from 'lucide-react';
import { useApp } from './AppContext';
import { apiFetch } from '../lib/api';
import { Avatar } from '../components/Avatar';
import type { MessageItem } from '../types';

export interface TypingState {
  userId: string;
  name: string;
  ts: number;
}

interface ActiveCallState {
  mode: 'voice' | 'video';
  targetId?: string;
  targetName: string;
  photoUrl?: string;
  status: 'calling' | 'ringing' | 'connected' | 'offline';
  error?: string;
}

interface IncomingCallState {
  fromUserId: string;
  fromName: string;
  fromPhotoUrl?: string;
  mode: 'voice' | 'video';
  offer: RTCSessionDescriptionInit;
}

interface RealtimeContextValue {
  typingByConv: Record<string, TypingState>;
  sendTyping: (conversationId: string, isTyping: boolean) => void;
  startCall: (mode: 'voice' | 'video', targetName: string, photoUrl?: string, targetId?: string) => Promise<void>;
  isInCall: boolean;
  sendSignal: (payload: Record<string, any>) => void;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

function formatSecs(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user, showToast, pauseAllMedia, refreshUnreadCount } = useApp();

  const [typingByConv, setTypingByConv] = useState<Record<string, TypingState>>({});
  const [callState, setCallState] = useState<ActiveCallState | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallState | null>(null);
  const [callSeconds, setCallSeconds] = useState(0);
  const [callMuted, setCallMuted] = useState(false);
  const [callCamOff, setCallCamOff] = useState(false);
  const [callFacing, setCallFacing] = useState<'user' | 'environment'>('user');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callStreamRef = useRef<MediaStream | null>(null);
  const callVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ringCtxRef = useRef<AudioContext | null>(null);
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = useRef<number | null>(null);
  const callStateRef = useRef(callState);
  const callSecondsRef = useRef(0);
  const callWasConnectedRef = useRef(false);
  const isCallerRef = useRef(false);

  callStateRef.current = callState;
  callSecondsRef.current = callSeconds;
  if (callState?.status === 'connected') callWasConnectedRef.current = true;

  const stopRingtone = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    if (ringCtxRef.current) {
      ringCtxRef.current.close().catch(() => {});
      ringCtxRef.current = null;
    }
  }, []);

  const startRingtone = useCallback(() => {
    stopRingtone();
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      ringCtxRef.current = ctx;
      const chime = () => {
        try {
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.setValueAtTime(659.25, now + 0.16);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.08, now + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.48);
        } catch {
          // ignore autoplay blocked
        }
      };
      chime();
      ringIntervalRef.current = setInterval(chime, 1800);
    } catch {
      // ignore
    }
  }, [stopRingtone]);

  useEffect(() => {
    if (incomingCall && !callState) {
      pauseAllMedia('incoming-call');
      startRingtone();
    } else {
      stopRingtone();
    }
    return () => stopRingtone();
  }, [incomingCall, callState, pauseAllMedia, startRingtone, stopRingtone]);

  const sendSignal = useCallback((payload: Record<string, any>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const sendTyping = useCallback(
    (conversationId: string, isTyping: boolean) => {
      if (!conversationId) return;
      sendSignal({ type: 'chat:typing', conversationId, isTyping });
    },
    [sendSignal]
  );

  const logCallEvent = useCallback(
    async (
      peerUid: string | undefined,
      mode: 'voice' | 'video',
      event: 'started' | 'ended' | 'missed' | 'declined',
      durationSec = 0
    ) => {
      if (!peerUid) return;
      try {
        await apiFetch<{ conversationId: string; message: MessageItem }>(
          `/api/conversations/by-peer/${peerUid}/call-log`,
          {
            method: 'POST',
            body: JSON.stringify({ mode, event, durationSec }),
          }
        );
      } catch {
        // ignore network hiccup
      }
    },
    []
  );

  const cleanupCallResources = useCallback(() => {
    stopRingtone();
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    callStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    callStreamRef.current = null;
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setMicLevel(0);
    setCallMuted(false);
    setCallCamOff(false);
    callWasConnectedRef.current = false;
    isCallerRef.current = false;
  }, [stopRingtone]);

  // Auto-expire typing indicators after 4s
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingByConv((prev) => {
        let changed = false;
        const next: Record<string, TypingState> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (now - v.ts < 4200) next[k] = v;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 1500);
    return () => clearInterval(timer);
  }, []);

  // Global persistent /ws connection for calls, typing, read receipts & instant messages
  useEffect(() => {
    if (!user?.uid) return;
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = async () => {
      if (closed) return;
      let query = '';
      try {
        const ticketRes = await apiFetch<{ ticket?: string }>('/api/auth/ws-ticket', { method: 'POST' });
        if (ticketRes?.ticket) query = `?ticket=${encodeURIComponent(ticketRes.ticket)}`;
      } catch {
        // Fallback to HttpOnly cookie on upgrade
      }
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws${query}`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'call:register' }));
      };

      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'chat:typing' && msg.conversationId && msg.fromUserId) {
            setTypingByConv((prev) => {
              if (!msg.isTyping) {
                if (!prev[msg.conversationId]) return prev;
                const copy = { ...prev };
                delete copy[msg.conversationId];
                return copy;
              }
              return {
                ...prev,
                [msg.conversationId]: {
                  userId: msg.fromUserId,
                  name: msg.fromName || 'Friend',
                  ts: Date.now(),
                },
              };
            });
          } else if (msg.type === 'chat:message' && msg.conversationId && msg.message) {
            setTypingByConv((prev) => {
              if (!prev[msg.conversationId]) return prev;
              const copy = { ...prev };
              delete copy[msg.conversationId];
              return copy;
            });
            window.dispatchEvent(new CustomEvent('tc-chat-message', { detail: msg }));
            if (msg.message.senderId !== user.uid) {
              refreshUnreadCount();
            }
          } else if (msg.type === 'chat:read' && msg.conversationId && msg.readerId) {
            window.dispatchEvent(new CustomEvent('tc-chat-read', { detail: msg }));
          } else if (msg.type === 'group:updated') {
            window.dispatchEvent(new CustomEvent('tc-group-updated', { detail: msg }));
          } else if (msg.type === 'chat:reaction') {
            window.dispatchEvent(new CustomEvent('tc-chat-reaction', { detail: msg }));
          } else if (msg.type === 'live:signal') {
            window.dispatchEvent(new CustomEvent('tc-live-signal', { detail: msg }));
          } else if (msg.type === 'live:state') {
            window.dispatchEvent(new CustomEvent('tc-live-state', { detail: msg }));
          } else if (msg.type === 'live:invite') {
            window.dispatchEvent(new CustomEvent('tc-live-invite', { detail: msg }));
            showToast(`${msg.fromName || 'A creator'} invited you to join their Live!`, 'info');
          } else if (msg.type === 'live:started') {
            window.dispatchEvent(new CustomEvent('tc-live-started', { detail: msg }));
            showToast(`${msg.session?.hostName || 'Someone'} just went Live!`, 'info');
          } else if (msg.type === 'live:ended') {
            window.dispatchEvent(new CustomEvent('tc-live-ended', { detail: msg }));
          } else if (msg.type === 'call:offer' && msg.fromUserId && msg.offer) {
            if (callStateRef.current) {
              sendSignal({ type: 'call:reject', toUserId: msg.fromUserId, reason: 'busy' });
              return;
            }
            setIncomingCall({
              fromUserId: msg.fromUserId,
              fromName: msg.fromName || 'Member',
              fromPhotoUrl: msg.fromPhotoUrl || '',
              mode: msg.mode === 'video' ? 'video' : 'voice',
              offer: msg.offer,
            });
            showToast(`Incoming ${msg.mode === 'video' ? 'video' : 'voice'} call from ${msg.fromName || 'Member'}`, 'info');
          } else if (msg.type === 'call:answer' && msg.answer && pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.answer));
            for (const c of pendingIceRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
            pendingIceRef.current = [];
            setCallState((prev) =>
              prev && prev.status !== 'connected' ? { ...prev, status: 'ringing' } : prev
            );
          } else if (msg.type === 'call:ice' && msg.candidate) {
            const pc = pcRef.current;
            if (pc && pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
            } else {
              pendingIceRef.current.push(msg.candidate);
            }
          } else if (msg.type === 'call:unavailable') {
            setCallState((prev) =>
              prev
                ? {
                    ...prev,
                    status: 'offline',
                    error: `${prev.targetName} is offline right now.`,
                  }
                : prev
            );
          } else if (msg.type === 'call:reject') {
            const cur = callStateRef.current;
            showToast(msg.reason === 'busy' ? 'User is on another call.' : 'Call was declined.', 'info');
            if (cur?.targetId && isCallerRef.current) {
              logCallEvent(cur.targetId, cur.mode, 'declined', 0);
            }
            cleanupCallResources();
            setCallState(null);
          } else if (msg.type === 'call:end') {
            showToast('Call ended.', 'info');
            cleanupCallResources();
            setCallState(null);
            setIncomingCall(null);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connect, 2200);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // Call timer
  useEffect(() => {
    if (!callState) {
      setCallSeconds(0);
      return;
    }
    const timer = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [callState]);

  useEffect(() => {
    const el = callVideoRef.current;
    if (!el || !localStream || callState?.mode !== 'video') return;
    if (el.srcObject !== localStream) el.srcObject = localStream;
    el.play().catch(() => {});
  }, [localStream, remoteStream, callState?.mode]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream && callState?.mode === 'video') {
      if (remoteVideoRef.current.srcObject !== remoteStream) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteAudioRef.current && remoteStream) {
      if (remoteAudioRef.current.srcObject !== remoteStream) {
        remoteAudioRef.current.srcObject = remoteStream;
      }
      remoteAudioRef.current.play().catch(() => {});
    }
  }, [remoteStream, callState?.mode]);

  useEffect(() => {
    callStreamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = !callMuted;
    });
  }, [callMuted, localStream]);

  useEffect(() => {
    callStreamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = !callCamOff;
    });
  }, [callCamOff, localStream]);

  // Mic level visualizer
  useEffect(() => {
    if (!localStream || localStream.getAudioTracks().length === 0) return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setMicLevel(callMuted ? 0 : Math.min(100, Math.round(avg * 2.2)));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // ignore
    }
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, [localStream, callMuted]);

  const acquireCallMedia = async (mode: 'voice' | 'video', facing: 'user' | 'environment') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera and microphone require HTTPS or a supported browser.');
    }
    if (mode === 'video') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        return { stream, gotVideo: true };
      } catch (err: any) {
        if (err?.name === 'NotFoundError' || err?.name === 'NotReadableError' || err?.name === 'OverconstrainedError') {
          const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          return { stream: audioStream, gotVideo: false, warning: 'Camera unavailable — continuing with voice only.' };
        }
        throw err;
      }
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false,
    });
    return { stream, gotVideo: false };
  };

  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ]);

  const loadRtcConfig = useCallback(async () => {
    try {
      const cfg = await apiFetch<{ iceServers: RTCIceServer[] }>('/api/rtc-config');
      if (Array.isArray(cfg?.iceServers) && cfg.iceServers.length > 0) {
        iceServersRef.current = cfg.iceServers;
      }
    } catch {
      // Keep default STUN servers
    }
  }, []);

  const createPeerConnection = (targetUserId: string) => {
    const pc = new RTCPeerConnection({
      iceServers: iceServersRef.current,
    });
    const remoteAgg = new MediaStream();
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sendSignal({
          type: 'call:ice',
          toUserId: targetUserId,
          candidate: ev.candidate.toJSON(),
        });
      }
    };
    pc.ontrack = (ev) => {
      if (ev.streams && ev.streams[0]) {
        setRemoteStream(ev.streams[0]);
      } else if (ev.track) {
        remoteAgg.addTrack(ev.track);
        setRemoteStream(new MediaStream(remoteAgg.getTracks()));
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        callWasConnectedRef.current = true;
        setCallState((prev) => (prev ? { ...prev, status: 'connected', error: undefined } : prev));
      } else if (pc.connectionState === 'connecting') {
        setCallState((prev) => (prev ? { ...prev, status: 'ringing' } : prev));
      } else if (pc.connectionState === 'failed') {
        setCallState((prev) =>
          prev
            ? {
                ...prev,
                error: 'Peer connection failed. On mobile/restricted networks, a TURN relay server may be required.',
              }
            : prev
        );
      } else if (pc.connectionState === 'disconnected') {
        setCallState((prev) => (prev ? { ...prev, error: 'Connection interrupted — trying to recover...' } : prev));
      }
    };
    pcRef.current = pc;
    return pc;
  };

  const startCall = useCallback(
    async (mode: 'voice' | 'video', targetName: string, photoUrl?: string, targetId?: string) => {
      pauseAllMedia('active-call');
      isCallerRef.current = true;
      callWasConnectedRef.current = false;
      setCallState({ mode, targetId, targetName, photoUrl, status: 'calling' });
      setCallMuted(false);
      setCallCamOff(false);
      // Log call started immediately in chat thread
      if (targetId) {
        logCallEvent(targetId, mode, 'started', 0);
      }
      try {
        await loadRtcConfig();
        const { stream, gotVideo, warning } = await acquireCallMedia(mode, callFacing);
        callStreamRef.current = stream;
        setLocalStream(stream);
        if (warning) {
          showToast(warning, 'info');
          setCallState((prev) => (prev ? { ...prev, mode: gotVideo ? prev.mode : 'voice', error: warning } : prev));
        }
        if (targetId && user) {
          const pc = createPeerConnection(targetId);
          stream.getTracks().forEach((tr) => pc.addTrack(tr, stream));
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal({
            type: 'call:offer',
            toUserId: targetId,
            fromName: user.displayName || user.username,
            fromPhotoUrl: user.photoUrl || '',
            mode: gotVideo ? 'video' : 'voice',
            offer,
          });
        } else {
          setCallState((prev) => (prev ? { ...prev, status: 'connected' } : prev));
        }
      } catch (err: any) {
        const reason =
          err?.name === 'NotAllowedError'
            ? 'Camera/microphone permission was denied. Allow access in your browser and try again.'
            : err?.name === 'NotFoundError'
            ? 'No camera or microphone was detected on this device.'
            : err?.message || 'Could not access camera/microphone.';
        showToast(reason, 'error');
        setCallState((prev) => (prev ? { ...prev, error: reason } : prev));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [callFacing, pauseAllMedia, logCallEvent, sendSignal, showToast, user]
  );

  const acceptIncomingCall = async () => {
    if (!incomingCall) return;
    const call = incomingCall;
    setIncomingCall(null);
    stopRingtone();
    isCallerRef.current = false;
    callWasConnectedRef.current = false;
    setCallState({
      mode: call.mode,
      targetId: call.fromUserId,
      targetName: call.fromName,
      photoUrl: call.fromPhotoUrl,
      status: 'ringing',
    });
    try {
      await loadRtcConfig();
      const { stream, gotVideo, warning } = await acquireCallMedia(call.mode, callFacing);
      callStreamRef.current = stream;
      setLocalStream(stream);
      if (warning) showToast(warning, 'info');
      const pc = createPeerConnection(call.fromUserId);
      stream.getTracks().forEach((tr) => pc.addTrack(tr, stream));
      await pc.setRemoteDescription(new RTCSessionDescription(call.offer));
      for (const c of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal({
        type: 'call:answer',
        toUserId: call.fromUserId,
        mode: gotVideo ? 'video' : 'voice',
        answer,
      });
    } catch (err: any) {
      showToast(err?.message || 'Could not answer call.', 'error');
      setCallState((prev) => (prev ? { ...prev, error: err?.message || 'Could not answer call.' } : prev));
    }
  };

  const declineIncomingCall = () => {
    if (!incomingCall) return;
    sendSignal({ type: 'call:reject', toUserId: incomingCall.fromUserId });
    logCallEvent(incomingCall.fromUserId, incomingCall.mode, 'declined', 0);
    setIncomingCall(null);
    stopRingtone();
  };

  const flipCallCamera = async () => {
    if (!callState || callState.mode !== 'video') return;
    const nextFacing = callFacing === 'user' ? 'environment' : 'user';
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      });
      const newVideoTrack = fresh.getVideoTracks()[0];
      if (!newVideoTrack) return;
      const current = callStreamRef.current;
      if (current) {
        const oldTrack = current.getVideoTracks()[0];
        if (oldTrack) {
          current.removeTrack(oldTrack);
          oldTrack.stop();
        }
        newVideoTrack.enabled = !callCamOff;
        current.addTrack(newVideoTrack);
        const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newVideoTrack);
        if (callVideoRef.current) {
          callVideoRef.current.srcObject = current;
          callVideoRef.current.play().catch(() => {});
        }
      }
      setCallFacing(nextFacing);
    } catch {
      showToast('Could not switch camera on this device.', 'error');
    }
  };

  const endCall = () => {
    const cur = callStateRef.current;
    const secs = callSecondsRef.current;
    const wasConnected = callWasConnectedRef.current;
    if (cur?.targetId) {
      sendSignal({ type: 'call:end', toUserId: cur.targetId });
      logCallEvent(
        cur.targetId,
        cur.mode,
        wasConnected ? 'ended' : cur.status === 'offline' ? 'missed' : 'ended',
        wasConnected ? secs : 0
      );
    }
    cleanupCallResources();
    setCallState(null);
  };

  return (
    <RealtimeContext.Provider
      value={{
        typingByConv,
        sendTyping,
        startCall,
        isInCall: Boolean(callState || incomingCall),
        sendSignal,
      }}
    >
      {children}

      {/* Hidden remote audio playback */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Global Incoming Call Popup (visible on ANY page!) */}
      {incomingCall && !callState && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[130] w-[92vw] max-w-sm rounded-2xl bg-zinc-950/95 border-2 border-[var(--tc-accent)] p-4 shadow-2xl flex items-center justify-between gap-3 text-white animate-bounce">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={incomingCall.fromName} photoUrl={incomingCall.fromPhotoUrl} size={46} ring />
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-[var(--tc-accent)] font-bold flex items-center gap-1">
                <PhoneIncoming className="w-3 h-3 animate-pulse" />
                Incoming {incomingCall.mode} call
              </div>
              <div className="font-display font-bold text-sm truncate">{incomingCall.fromName}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={declineIncomingCall}
              className="w-10 h-10 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center transition"
              title="Decline"
              aria-label="Decline call"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={acceptIncomingCall}
              className="w-10 h-10 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center animate-pulse transition"
              title="Answer"
              aria-label="Answer call"
            >
              {incomingCall.mode === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}

      {/* Global Active Voice / Video Call Overlay */}
      {callState && (
        <div className="fixed inset-0 z-[125] bg-zinc-950/95 flex flex-col items-center justify-between p-6 sm:p-8 text-white">
          <div className="text-center space-y-1">
            <div className="text-xs uppercase tracking-widest text-[var(--tc-accent)] font-bold">
              {callState.mode === 'video' ? 'Video Call' : 'Voice Call'} ·{' '}
              {callState.status === 'connected'
                ? 'Connected'
                : callState.status === 'ringing'
                ? 'Connecting...'
                : callState.status === 'offline'
                ? 'User offline'
                : 'Calling...'}
            </div>
            <h2 className="font-display text-2xl font-extrabold">{callState.targetName}</h2>
            <div className="text-sm text-zinc-400">{formatSecs(callSeconds)}</div>
            {callState.error && (
              <div className="mt-2 max-w-sm mx-auto px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px]">
                {callState.error}
              </div>
            )}
          </div>

          {callState.mode === 'video' ? (
            <div className="relative w-full max-w-lg h-[55dvh] max-h-[460px] rounded-3xl overflow-hidden bg-zinc-900 border border-[var(--tc-accent)]/40 flex items-center justify-center">
              {/* Remote stream stays mounted stably */}
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className={`w-full h-full object-cover transition-opacity ${remoteStream ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
              />
              {/* Single stable local video ref — CSS toggles between full-screen & PiP so srcObject is NEVER lost! */}
              <video
                ref={callVideoRef}
                autoPlay
                muted
                playsInline
                className={`${
                  remoteStream
                    ? 'absolute bottom-3 right-3 w-24 h-32 sm:w-28 sm:h-36 rounded-2xl border-2 border-[var(--tc-accent)] shadow-xl z-10'
                    : 'absolute inset-0 w-full h-full'
                } object-cover ${callFacing === 'user' ? '-scale-x-100' : ''} ${
                  callCamOff ? 'opacity-10' : 'opacity-100'
                }`}
              />
              {callCamOff && !remoteStream && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-zinc-300 text-xs font-bold z-20">
                  <VideoOff className="w-8 h-8" /> Camera off
                </div>
              )}
              {!localStream && !callState.error && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-zinc-300 text-xs font-bold z-20">
                  <Video className="w-8 h-8 animate-pulse text-[var(--tc-accent)]" /> Connecting camera...
                </div>
              )}
              {localStream && !remoteStream && callState.status !== 'offline' && (
                <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-black/65 border border-white/15 text-[11px] font-bold text-zinc-200 z-20">
                  {callState.status === 'ringing' ? 'Connecting video stream...' : 'Waiting for answer...'}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-6">
              <Avatar name={callState.targetName} photoUrl={callState.photoUrl} size={128} ring />
              <div className="flex items-end gap-1.5 h-8" aria-label="Microphone level">
                {[0.35, 0.65, 1, 0.75, 0.45, 0.85, 0.5].map((mult, i) => {
                  const h = callMuted ? 4 : Math.max(4, Math.min(32, Math.round((micLevel / 100) * 32 * mult + 4)));
                  return (
                    <span
                      key={i}
                      className="w-1.5 rounded-full bg-[var(--tc-accent)] transition-all duration-100"
                      style={{ height: `${h}px` }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setCallMuted((m) => !m)}
              className={`w-12 h-12 rounded-full flex items-center justify-center border ${
                callMuted ? 'bg-red-500/20 border-red-400 text-red-300' : 'bg-white/10 border-white/20 text-white'
              }`}
              title={callMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {callMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            {callState.mode === 'video' && (
              <>
                <button
                  type="button"
                  onClick={() => setCallCamOff((c) => !c)}
                  className={`w-12 h-12 rounded-full flex items-center justify-center border ${
                    callCamOff ? 'bg-red-500/20 border-red-400 text-red-300' : 'bg-white/10 border-white/20 text-white'
                  }`}
                  title={callCamOff ? 'Turn camera on' : 'Turn camera off'}
                >
                  {callCamOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={flipCallCamera}
                  className="w-12 h-12 rounded-full bg-white/10 border border-white/20 text-white flex items-center justify-center"
                  title="Switch camera"
                >
                  <SwitchCamera className="w-5 h-5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={endCall}
              className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-xl"
              title="End call"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}
    </RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used within RealtimeProvider');
  return ctx;
}
