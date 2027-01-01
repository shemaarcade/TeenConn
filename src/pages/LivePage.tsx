import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Radio,
  Plus,
  Send,
  Users,
  Square,
  Video,
  VideoOff,
  Mic,
  MicOff,
  UserPlus,
  Hand,
  Check,
  X,
  Volume2,
  VolumeX,
  PhoneOff,
  Eye,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import type { LiveParticipantProfile, LiveSessionItem, UserProfile } from '../types';
import { Avatar } from '../components/Avatar';

interface ChatMsg {
  sender: string;
  text: string;
  ts: string;
}

interface RemotePeerTile {
  userId: string;
  userName: string;
  photoUrl?: string;
  stream: MediaStream | null;
}

function RemoteVideoTile({
  tile,
  isHost,
  muted,
}: {
  tile: RemotePeerTile;
  isHost: boolean;
  muted: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasVideoTrack, setHasVideoTrack] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (tile.stream) {
      el.srcObject = tile.stream;
      el.play().catch(() => {});
      const checkTracks = () => {
        const vt = tile.stream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) ?? false;
        setHasVideoTrack(vt);
      };
      checkTracks();
      tile.stream.addEventListener('addtrack', checkTracks);
      tile.stream.addEventListener('removetrack', checkTracks);
      return () => {
        tile.stream?.removeEventListener('addtrack', checkTracks);
        tile.stream?.removeEventListener('removetrack', checkTracks);
      };
    } else {
      el.srcObject = null;
      setHasVideoTrack(false);
    }
  }, [tile.stream]);

  return (
    <div className="relative bg-zinc-950 rounded-xl overflow-hidden border border-white/10 min-h-[200px] sm:min-h-[240px] flex items-center justify-center">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={`w-full h-full object-cover ${hasVideoTrack ? 'block' : 'hidden'}`}
      />
      {!hasVideoTrack && (
        <div className="flex flex-col items-center gap-2.5 px-4 py-6 text-center">
          <Avatar name={tile.userName} photoUrl={tile.photoUrl} size={72} ring />
          <p className="text-xs text-zinc-400">
            {tile.stream ? 'Audio only' : 'Connecting stream...'}
          </p>
        </div>
      )}
      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-sm border border-white/10">
        <span className={`w-2 h-2 rounded-full ${isHost ? 'bg-[var(--tc-accent)]' : 'bg-emerald-400'}`} />
        <span className="text-[11px] font-bold text-white truncate max-w-[140px]">{tile.userName}</span>
        {isHost && (
          <span className="text-[9px] font-extrabold uppercase text-[var(--tc-accent)]">Host</span>
        )}
      </div>
    </div>
  );
}

export function LivePage() {
  const { user, showToast } = useApp();
  const [sessions, setSessions] = useState<LiveSessionItem[]>([]);
  const [activeRoom, setActiveRoom] = useState<LiveSessionItem | null>(null);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [msgText, setMsgText] = useState('');
  const [title, setTitle] = useState('');
  const [sessionType, setSessionType] = useState<LiveSessionItem['sessionType']>('listening');
  const [showCreate, setShowCreate] = useState(false);
  const [startWithCamera, setStartWithCamera] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [presenceCount, setPresenceCount] = useState(1);
  const [remoteAudioMuted, setRemoteAudioMuted] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerError, setPeerError] = useState<string | null>(null);

  // Invite friends modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteUsers, setInviteUsers] = useState<UserProfile[]>([]);
  const [inviteSearch, setInviteSearch] = useState('');
  const [loadingInviteUsers, setLoadingInviteUsers] = useState(false);
  const [requestingJoin, setRequestingJoin] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const iceConfigRef = useRef<RTCConfiguration>({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const activeRoomRef = useRef<LiveSessionItem | null>(null);
  const isBroadcasterRef = useRef(false);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  const isHost = !!user && !!activeRoom && activeRoom.hostId === user.uid;
  const isParticipant =
    !!user &&
    !!activeRoom &&
    (activeRoom.hostId === user.uid || (activeRoom.participantIds || []).includes(user.uid));
  const isInvited = !!user && !!activeRoom && (activeRoom.invitedUserIds || []).includes(user.uid);
  const hasPendingRequest =
    !!user && !!activeRoom && (activeRoom.pendingRequestUserIds || []).includes(user.uid);

  useEffect(() => {
    isBroadcasterRef.current = isParticipant;
  }, [isParticipant]);

  // Load ICE/TURN config from backend
  useEffect(() => {
    apiFetch<{ iceServers?: RTCIceServer[] }>('/api/rtc-config')
      .then((res) => {
        if (Array.isArray(res?.iceServers) && res.iceServers.length > 0) {
          iceConfigRef.current = { iceServers: res.iceServers };
        }
      })
      .catch(() => {});
  }, []);

  const loadSessions = useCallback(() => {
    return apiFetch<{ sessions: LiveSessionItem[] }>('/api/live-sessions')
      .then((res) => {
        const list = res.sessions || [];
        setSessions(list);
        return list;
      })
      .catch(() => []);
  }, []);

  useEffect(() => {
    loadSessions().then((list) => {
      try {
        const openId = sessionStorage.getItem('tc_open_live_room_id');
        if (openId) {
          sessionStorage.removeItem('tc_open_live_room_id');
          const match = list.find((s) => s.id === openId);
          if (match) setActiveRoom(match);
        }
      } catch {
        // ignore storage errors
      }
    });
  }, [loadSessions]);

  // React to global live events from RealtimeContext
  useEffect(() => {
    const onStarted = () => {
      void loadSessions();
    };
    const onEnded = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      const endedId = detail?.room;
      void loadSessions();
      if (endedId && activeRoomRef.current?.id === endedId) {
        showToast('The host ended this live session.', 'info');
        setActiveRoom(null);
      }
    };
    const onInvite = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail?.session) {
        void loadSessions();
        if (activeRoomRef.current?.id === detail.session.id) {
          setActiveRoom(detail.session);
        }
      }
    };
    window.addEventListener('tc-live-started', onStarted);
    window.addEventListener('tc-live-ended', onEnded);
    window.addEventListener('tc-live-invite', onInvite);
    return () => {
      window.removeEventListener('tc-live-started', onStarted);
      window.removeEventListener('tc-live-ended', onEnded);
      window.removeEventListener('tc-live-invite', onInvite);
    };
  }, [loadSessions, showToast]);

  const sendRoomSignal = useCallback((payload: Record<string, any>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const closeAllPeers = useCallback(() => {
    peersRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // ignore
      }
    });
    peersRef.current.clear();
    pendingIceRef.current.clear();
    setRemoteStreams({});
    setPeerError(null);
  }, []);

  const stopMedia = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCameraOn(false);
    // Remove outgoing tracks from active peer connections so remotes see avatar fallback
    peersRef.current.forEach((pc) => {
      pc.getSenders().forEach((sender) => {
        if (sender.track) {
          try {
            sender.replaceTrack(null).catch(() => {});
          } catch {
            // ignore
          }
        }
      });
    });
  }, []);

  const attachLocalTracksToPeers = useCallback((stream: MediaStream) => {
    peersRef.current.forEach((pc, peerId) => {
      const senders = pc.getSenders();
      stream.getTracks().forEach((track) => {
        const existing = senders.find((s) => s.track?.kind === track.kind);
        if (existing) {
          existing.replaceTrack(track).catch(() => {});
        } else {
          try {
            pc.addTrack(track, stream);
          } catch {
            // ignore
          }
        }
      });
      // Renegotiate offer so remote peer receives new tracks
      if (pc.signalingState === 'stable') {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            sendRoomSignal({
              type: 'live:signal',
              toUserId: peerId,
              signalType: 'offer',
              offer,
            });
          })
          .catch(() => {});
      }
    });
  }, [sendRoomSignal]);

  const startLocalMedia = useCallback(
    async (withVideo: boolean) => {
      setMediaError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('Camera/microphone is not supported in this browser.');
        showToast('Camera/mic not supported in this browser.', 'error');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: withVideo ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : false,
          audio: true,
        });
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        stream.getAudioTracks().forEach((t) => {
          t.enabled = micOn;
        });
        streamRef.current = stream;
        setCameraOn(withVideo && stream.getVideoTracks().length > 0);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
        attachLocalTracksToPeers(stream);
      } catch (err: any) {
        const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
        if (withVideo) {
          // Try audio-only fallback
          try {
            const audioStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
            audioStream.getAudioTracks().forEach((t) => {
              t.enabled = micOn;
            });
            streamRef.current = audioStream;
            setCameraOn(false);
            setMediaError('Camera unavailable or denied — broadcasting audio with your profile avatar.');
            attachLocalTracksToPeers(audioStream);
            return;
          } catch {
            // Fall through to full error
          }
        }
        setCameraOn(false);
        const msg = denied
          ? 'Camera/mic permission was denied. Allow access in browser settings to broadcast.'
          : 'Could not access camera or microphone on this device.';
        setMediaError(msg);
        showToast(msg, 'error');
      }
    },
    [attachLocalTracksToPeers, micOn, showToast]
  );

  // Sync local video element when cameraOn toggles
  useEffect(() => {
    if (localVideoRef.current && streamRef.current && cameraOn) {
      localVideoRef.current.srcObject = streamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
  }, [cameraOn]);

  const getOrCreatePeer = useCallback(
    (peerId: string) => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(iceConfigRef.current);

      if (isBroadcasterRef.current && streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, streamRef.current!);
        });
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendRoomSignal({
            type: 'live:signal',
            toUserId: peerId,
            signalType: 'candidate',
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams && ev.streams[0] ? ev.streams[0] : new MediaStream([ev.track]);
        setRemoteStreams((prev) => ({ ...prev, [peerId]: remoteStream }));
        setPeerError(null);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          setPeerError('A live media connection failed (a TURN server may be required on strict mobile networks).');
        }
        if (pc.connectionState === 'closed') {
          setRemoteStreams((prev) => {
            if (!prev[peerId]) return prev;
            const copy = { ...prev };
            delete copy[peerId];
            return copy;
          });
        }
      };

      peersRef.current.set(peerId, pc);
      return pc;
    },
    [sendRoomSignal]
  );

  const flushPendingIce = async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const c of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore stale ICE candidate
      }
    }
  };

  // Room WebSocket lifecycle (chat + presence + live:signal + live:state)
  useEffect(() => {
    if (!activeRoom?.id || !user) return;
    const roomId = activeRoom.id;
    let cancelled = false;
    let socket: WebSocket | null = null;
    setChat([]);
    setRemoteStreams({});
    setMediaError(null);
    setPeerError(null);

    (async () => {
      let query = '';
      try {
        const ticketRes = await apiFetch<{ ticket?: string }>('/api/auth/ws-ticket', { method: 'POST' });
        if (ticketRes?.ticket) query = `?ticket=${encodeURIComponent(ticketRes.ticket)}`;
      } catch {
        // Fallback to HttpOnly cookie
      }
      if (cancelled) return;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws${query}`);
      socket = ws;
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join', roomId }));
        // Announce presence so active broadcasters (host/co-hosts) send WebRTC offers
        const room = activeRoomRef.current;
        if (room) {
          const broadcasters = Array.from(new Set([room.hostId, ...(room.participantIds || [])])).filter(
            (id) => id && id !== user.uid
          );
          broadcasters.forEach((bId) => {
            ws.send(
              JSON.stringify({
                type: 'live:signal',
                toUserId: bId,
                signalType: 'hello',
              })
            );
          });
        }
      };

      ws.onmessage = async (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'presence') {
          setPresenceCount(msg.count || 1);
          return;
        }
        if (msg.type === 'chat') {
          setChat((prev) => [...prev.slice(-79), { sender: msg.userName, text: msg.text, ts: msg.ts }]);
          return;
        }
        if (msg.type === 'live:ended') {
          showToast('Live session ended.', 'info');
          setActiveRoom(null);
          return;
        }
        if (msg.type === 'live:state' && msg.session) {
          setActiveRoom(msg.session);
          setSessions((prev) => prev.map((s) => (s.id === msg.session.id ? msg.session : s)));
          if (msg.action === 'request_join' && activeRoomRef.current?.hostId === user.uid) {
            showToast(`${msg.userName || 'Someone'} requested to join the stage.`, 'info');
          }
          if (msg.action === 'participant_removed' && msg.userId === user.uid) {
            stopMedia();
            showToast('You were moved back to viewer.', 'info');
          }
          if (msg.action === 'participant_joined' && msg.userId === user.uid) {
            showToast('You are now on stage! Turn on your mic or camera when ready.', 'success');
          }
          return;
        }
        if (msg.type === 'live:signal' && msg.fromUserId && msg.fromUserId !== user.uid) {
          const fromId = String(msg.fromUserId);
          const sType = String(msg.signalType || '');

          if (sType === 'hello') {
            // Only active broadcasters send an offer to a joining viewer/participant
            if (!isBroadcasterRef.current) return;
            try {
              const pc = getOrCreatePeer(fromId);
              if (!streamRef.current) {
                // Still allow renegotiation later if media is started; no tracks yet
                return;
              }
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              sendRoomSignal({
                type: 'live:signal',
                toUserId: fromId,
                signalType: 'offer',
                offer,
              });
            } catch {
              // ignore
            }
            return;
          }

          if (sType === 'offer' && msg.offer) {
            try {
              const pc = getOrCreatePeer(fromId);
              await pc.setRemoteDescription(new RTCSessionDescription(msg.offer));
              await flushPendingIce(fromId, pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              sendRoomSignal({
                type: 'live:signal',
                toUserId: fromId,
                signalType: 'answer',
                answer,
              });
            } catch {
              // ignore
            }
            return;
          }

          if (sType === 'answer' && msg.answer) {
            const pc = peersRef.current.get(fromId);
            if (!pc) return;
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.answer));
              await flushPendingIce(fromId, pc);
            } catch {
              // ignore
            }
            return;
          }

          if (sType === 'candidate' && msg.candidate) {
            const pc = peersRef.current.get(fromId);
            if (pc && pc.remoteDescription) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
              } catch {
                // ignore
              }
            } else {
              const list = pendingIceRef.current.get(fromId) || [];
              list.push(msg.candidate);
              pendingIceRef.current.set(fromId, list.slice(-40));
            }
          }
        }
      };
    })();

    return () => {
      cancelled = true;
      closeAllPeers();
      socket?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom?.id, user?.uid]);

  useEffect(() => {
    return () => {
      closeAllPeers();
      stopMedia();
    };
  }, [closeAllPeers, stopMedia]);

  const toggleCamera = () => {
    if (!isParticipant) return;
    if (cameraOn) {
      if (streamRef.current) {
        streamRef.current.getVideoTracks().forEach((t) => t.stop());
      }
      setCameraOn(false);
    } else {
      void startLocalMedia(true);
    }
  };

  const toggleMic = () => {
    if (!isParticipant) return;
    const next = !micOn;
    setMicOn(next);
    if (!streamRef.current && next) {
      void startLocalMedia(cameraOn);
      return;
    }
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const res = await apiFetch<{ session: LiveSessionItem }>('/api/live-sessions', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), sessionType }),
      });
      setSessions((prev) => [res.session, ...prev]);
      setActiveRoom(res.session);
      setTitle('');
      setShowCreate(false);
      await startLocalMedia(startWithCamera);
      showToast('Live room started! Your followers were notified.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not start room.', 'error');
    }
  };

  const handleEnd = async (id: string) => {
    try {
      await apiFetch(`/api/live-sessions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ended' }),
      });
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeRoom?.id === id) {
        closeAllPeers();
        stopMedia();
        setActiveRoom(null);
      }
      showToast('Live room ended.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not end live room.', 'error');
    }
  };

  const handleLeaveRoom = () => {
    closeAllPeers();
    stopMedia();
    setActiveRoom(null);
  };

  const handleRequestJoinStage = async () => {
    if (!activeRoom) return;
    setRequestingJoin(true);
    try {
      const res = await apiFetch<{ session: LiveSessionItem }>(`/api/live-sessions/${activeRoom.id}/request-join`, {
        method: 'POST',
      });
      setActiveRoom(res.session);
      showToast('Request sent to the host.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not request to join.', 'error');
    } finally {
      setRequestingJoin(false);
    }
  };

  const handleInviteRespond = async (accept: boolean) => {
    if (!activeRoom) return;
    try {
      const res = await apiFetch<{ session: LiveSessionItem; role: string }>(
        `/api/live-sessions/${activeRoom.id}/invite-respond`,
        {
          method: 'POST',
          body: JSON.stringify({ accept }),
        }
      );
      setActiveRoom(res.session);
      if (accept) {
        await startLocalMedia(false);
        showToast('Joined stage (audio on — tap camera to turn on video).', 'success');
      } else {
        showToast('Invitation declined.', 'info');
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not respond to invitation.', 'error');
    }
  };

  const handleManageParticipant = async (targetUserId: string, action: 'approve' | 'decline' | 'remove' | 'leave') => {
    if (!activeRoom) return;
    try {
      const res = await apiFetch<{ session: LiveSessionItem }>(
        `/api/live-sessions/${activeRoom.id}/manage-participant`,
        {
          method: 'POST',
          body: JSON.stringify({ userId: targetUserId, action }),
        }
      );
      setActiveRoom(res.session);
      if (action === 'leave') {
        stopMedia();
        showToast('Left stage — now watching as viewer.', 'info');
      } else if (action === 'approve') {
        showToast('Participant approved on stage.', 'success');
      } else if (action === 'remove') {
        showToast('Participant moved back to viewer.', 'info');
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not update participant.', 'error');
    }
  };

  const openInviteModal = async () => {
    setInviteOpen(true);
    setInviteSearch('');
    setLoadingInviteUsers(true);
    try {
      const res = await apiFetch<{ users: UserProfile[] }>('/api/users');
      setInviteUsers((res.users || []).filter((u) => u.uid !== user?.uid));
    } catch {
      showToast('Could not load users to invite.', 'error');
    } finally {
      setLoadingInviteUsers(false);
    }
  };

  const handleInviteUser = async (targetUid: string) => {
    if (!activeRoom) return;
    try {
      const res = await apiFetch<{ session: LiveSessionItem }>(`/api/live-sessions/${activeRoom.id}/invite`, {
        method: 'POST',
        body: JSON.stringify({ userId: targetUid }),
      });
      setActiveRoom(res.session);
      showToast('Invitation sent!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not send invite.', 'error');
    }
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim() || !wsRef.current || wsRef.current.readyState !== 1) return;
    wsRef.current.send(JSON.stringify({ type: 'chat', text: msgText.trim() }));
    setMsgText('');
  };

  // Build stage tiles for remote broadcasters (never self)
  const participantProfiles: LiveParticipantProfile[] = activeRoom?.participantProfiles || [];
  const remoteStageTiles: RemotePeerTile[] = activeRoom
    ? Array.from(new Set([activeRoom.hostId, ...(activeRoom.participantIds || [])]))
        .filter((uid) => uid && uid !== user?.uid)
        .map((uid) => {
          const prof = participantProfiles.find((p) => p.uid === uid);
          return {
            userId: uid,
            userName: prof?.displayName || (uid === activeRoom.hostId ? activeRoom.hostName : 'Guest'),
            photoUrl: prof?.photoUrl,
            stream: remoteStreams[uid] || null,
          };
        })
    : [];

  const pendingProfiles = (activeRoom?.pendingRequestUserIds || []).map((uid) => {
    const known = inviteUsers.find((u) => u.uid === uid) || participantProfiles.find((p) => p.uid === uid);
    return { uid, label: known?.displayName || `User ${uid.slice(-4)}` };
  });

  const stageTileCount = (isParticipant ? 1 : 0) + remoteStageTiles.length;
  const filteredInviteUsers = inviteUsers.filter((u) => {
    const q = inviteSearch.trim().toLowerCase();
    if (!q) return true;
    return u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
  });

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="relative tc-card overflow-hidden p-5 sm:p-6">
        <img
          src="/src/assets/images/tc_live_lounge_1798472117949.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
        />
        <div className="relative z-10 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider mb-1">
              <Radio className="w-4 h-4" /> Real-Time Rooms
            </div>
            <h1 className="font-display text-2xl font-extrabold">Live Experiences</h1>
            <p className="text-xs text-[var(--tc-muted)]">
              Watch live streams as a viewer, or go live and invite friends on stage (peer-to-peer WebRTC, best for small groups).
            </p>
          </div>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="tc-btn-primary px-4 py-2 text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Go Live
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="tc-card p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Room title (e.g. Late night Afrobeats listening)"
              className="tc-input flex-1 min-w-[200px] px-3.5 py-2 text-xs"
              required
            />
            <select
              value={sessionType}
              onChange={(e) => setSessionType(e.target.value as any)}
              className="tc-input px-3 py-2 text-xs"
            >
              <option value="listening">Listening Party</option>
              <option value="music">Music Jam</option>
              <option value="audio">Audio Lounge</option>
              <option value="creative">Creative Studio</option>
              <option value="fashion">Fashion Talk</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-[var(--tc-border)]">
            <button
              type="button"
              onClick={() => setStartWithCamera((v) => !v)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                startWithCamera
                  ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]'
                  : 'border-[var(--tc-border)] bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]'
              }`}
            >
              {startWithCamera ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
              <span>{startWithCamera ? 'Start with Camera ON' : 'Audio Only (Show Avatar)'}</span>
            </button>

            <button type="submit" className="tc-btn-primary px-5 py-2 text-xs font-bold">
              Start Room
            </button>
          </div>
        </form>
      )}

      {activeRoom && (
        <div className="tc-card overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-[var(--tc-accent-soft)] border-b border-[var(--tc-border)] flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--tc-accent)] flex items-center gap-1.5 flex-wrap">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                <span>LIVE · {activeRoom.sessionType.toUpperCase()}</span>
                <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-extrabold uppercase text-white">
                  {isHost ? 'Host' : isParticipant ? 'On Stage' : 'Viewer'}
                </span>
              </div>
              <h3 className="font-display font-bold text-base truncate">{activeRoom.title}</h3>
              <div className="text-[11px] text-[var(--tc-muted)]">Hosted by {activeRoom.hostName}</div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/20">
                <Eye className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> {presenceCount}
              </span>
              {isHost && (
                <button
                  type="button"
                  onClick={openInviteModal}
                  className="tc-btn-ghost px-3 py-1.5 text-xs font-bold flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Invite
                </button>
              )}
              {isHost && (
                <button
                  type="button"
                  onClick={() => handleEnd(activeRoom.id)}
                  className="px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Square className="w-3 h-3" /> End
                </button>
              )}
              {!isHost && isParticipant && (
                <button
                  type="button"
                  onClick={() => handleManageParticipant(user!.uid, 'leave')}
                  className="tc-btn-ghost px-3 py-1.5 text-xs font-bold flex items-center gap-1 text-amber-400"
                >
                  <PhoneOff className="w-3.5 h-3.5" /> Leave Stage
                </button>
              )}
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="tc-btn-ghost px-3 py-1.5 text-xs font-bold"
              >
                Leave
              </button>
            </div>
          </div>

          {/* Viewer Invite Banner */}
          {!isParticipant && isInvited && (
            <div className="px-4 py-3 bg-emerald-500/15 border-b border-emerald-500/30 flex items-center justify-between gap-3 flex-wrap">
              <div className="text-xs font-bold text-emerald-300">
                {activeRoom.hostName} invited you to join the live stage!
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleInviteRespond(true)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black text-xs font-bold flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" /> Accept
                </button>
                <button
                  type="button"
                  onClick={() => handleInviteRespond(false)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs font-bold flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Decline
                </button>
              </div>
            </div>
          )}

          {/* Host Pending Join Requests */}
          {isHost && pendingProfiles.length > 0 && (
            <div className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/30 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Requests to join stage ({pendingProfiles.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {pendingProfiles.map((p) => (
                  <div
                    key={p.uid}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/30 border border-white/10 text-xs"
                  >
                    <span className="font-semibold">{p.label}</span>
                    <button
                      type="button"
                      onClick={() => handleManageParticipant(p.uid, 'approve')}
                      className="p-1 rounded-lg bg-emerald-500 text-black hover:opacity-90"
                      title="Approve"
                      aria-label={`Approve ${p.label}`}
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleManageParticipant(p.uid, 'decline')}
                      className="p-1 rounded-lg bg-red-500/80 text-white hover:opacity-90"
                      title="Decline"
                      aria-label={`Decline ${p.label}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Alerts for camera/mic or peer connection errors */}
          {(mediaError || peerError) && (
            <div className="px-4 py-2 bg-red-500/15 border-b border-red-500/30 flex items-center gap-2 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{mediaError || peerError}</span>
            </div>
          )}

          {/* Live Stage Grid */}
          <div className="relative bg-black p-3">
            <div
              className={`grid gap-2.5 ${
                stageTileCount <= 1
                  ? 'grid-cols-1'
                  : stageTileCount === 2
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {/* Self tile ONLY when Host or approved Participant */}
              {isParticipant && (
                <div className="relative bg-zinc-950 rounded-xl overflow-hidden border border-[var(--tc-accent)]/40 min-h-[200px] sm:min-h-[240px] flex items-center justify-center">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover scale-x-[-1] ${cameraOn ? 'block' : 'hidden'}`}
                  />
                  {!cameraOn && (
                    <div className="flex flex-col items-center gap-2.5 text-center px-4 py-6">
                      <Avatar name={user?.displayName || 'You'} photoUrl={user?.photoUrl} size={76} ring />
                      <p className="text-xs text-zinc-400">
                        Camera is OFF — viewers see your profile avatar
                      </p>
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 border border-white/10">
                    <span className="w-2 h-2 rounded-full bg-[var(--tc-accent)]" />
                    <span className="text-[11px] font-bold text-white">You</span>
                    {isHost && (
                      <span className="text-[9px] font-extrabold uppercase text-[var(--tc-accent)]">Host</span>
                    )}
                  </div>
                </div>
              )}

              {/* Remote stage tiles */}
              {remoteStageTiles.map((tile) => (
                <RemoteVideoTile
                  key={tile.userId}
                  tile={tile}
                  isHost={tile.userId === activeRoom.hostId}
                  muted={remoteAudioMuted}
                />
              ))}

              {/* Empty state fallback if somehow zero tiles */}
              {stageTileCount === 0 && (
                <div className="min-h-[200px] flex items-center justify-center text-xs text-zinc-400">
                  Waiting for the host stream...
                </div>
              )}
            </div>

            {/* Stage Controls Bar */}
            <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
              {isParticipant ? (
                <>
                  <button
                    type="button"
                    onClick={toggleCamera}
                    className={`p-2.5 rounded-full transition ${
                      cameraOn
                        ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                        : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                    title={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                    aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                  >
                    {cameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleMic}
                    className={`p-2.5 rounded-full transition ${
                      micOn ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-red-500 text-white'
                    }`}
                    title={micOn ? 'Mute mic' : 'Unmute mic'}
                    aria-label={micOn ? 'Mute mic' : 'Unmute mic'}
                  >
                    {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={hasPendingRequest || requestingJoin}
                  onClick={handleRequestJoinStage}
                  className="px-4 py-2 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Hand className="w-3.5 h-3.5" />
                  {hasPendingRequest ? 'Request Pending...' : 'Request to Join Stage'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setRemoteAudioMuted((v) => !v)}
                className={`p-2.5 rounded-full transition ${
                  remoteAudioMuted ? 'bg-red-500/80 text-white' : 'bg-white/15 text-white hover:bg-white/25'
                }`}
                title={remoteAudioMuted ? 'Unmute stream audio' : 'Mute stream audio'}
                aria-label={remoteAudioMuted ? 'Unmute stream audio' : 'Mute stream audio'}
              >
                {remoteAudioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* On-stage participant strip for Host management */}
          {isHost && (activeRoom.participantProfiles || []).length > 1 && (
            <div className="px-4 py-2.5 border-t border-[var(--tc-border)] flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[var(--tc-muted)]">On stage:</span>
              {(activeRoom.participantProfiles || [])
                .filter((p) => p.uid !== activeRoom.hostId)
                .map((p) => (
                  <span
                    key={p.uid}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--tc-surface-muted)] text-[11px] font-semibold"
                  >
                    {p.displayName}
                    <button
                      type="button"
                      onClick={() => handleManageParticipant(p.uid, 'remove')}
                      className="text-red-400 hover:text-red-300"
                      title={`Remove ${p.displayName} from stage`}
                      aria-label={`Remove ${p.displayName} from stage`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
            </div>
          )}

          {/* Live Chat */}
          <div className="h-52 overflow-y-auto p-4 space-y-2 border-t border-[var(--tc-border)] tc-scroll-smooth">
            {chat.length === 0 ? (
              <p className="text-xs text-[var(--tc-muted)] text-center py-6">Say hi to the room!</p>
            ) : (
              chat.map((m, i) => (
                <div key={i} className="text-xs">
                  <span className="font-bold text-[var(--tc-accent)] mr-1.5">{m.sender}:</span>
                  <span className="break-words">{m.text}</span>
                </div>
              ))
            )}
          </div>

          <form onSubmit={sendChat} className="p-3 border-t border-[var(--tc-border)] flex gap-2">
            <input
              type="text"
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
              placeholder="Chat in live room..."
              className="tc-input flex-1 px-3 py-2 text-xs"
            />
            <button type="submit" className="tc-btn-primary px-4 py-2 text-xs font-bold">
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Open Live Rooms List */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {sessions.length === 0 ? (
          <div className="tc-card sm:col-span-2 p-8 text-center text-xs text-[var(--tc-muted)]">
            No live rooms open right now. Click Go Live to start one!
          </div>
        ) : (
          sessions.map((s) => (
            <div key={s.id} className="tc-card p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase text-[var(--tc-accent)] flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  {s.sessionType}
                </div>
                <div className="font-display font-bold text-sm truncate">{s.title}</div>
                <div className="text-[11px] text-[var(--tc-muted)] flex items-center gap-2">
                  <span>by {s.hostName}</span>
                  <span className="inline-flex items-center gap-0.5">
                    <Users className="w-3 h-3" /> {s.participantsCount || 1} on stage
                  </span>
                </div>
              </div>
              <button
                onClick={() => setActiveRoom(s)}
                className="tc-btn-primary px-3.5 py-1.5 text-xs font-bold shrink-0"
              >
                Watch
              </button>
            </div>
          ))
        )}
      </div>

      {/* Host Invite Friends Modal */}
      {inviteOpen && activeRoom && (
        <div
          className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInviteOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-border)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--tc-border)]">
              <h3 className="font-display font-bold text-sm">Invite to Stage</h3>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
                aria-label="Close invite modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-[var(--tc-border)]">
              <input
                type="text"
                value={inviteSearch}
                onChange={(e) => setInviteSearch(e.target.value)}
                placeholder="Search people..."
                className="tc-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1 tc-scroll-smooth">
              {loadingInviteUsers ? (
                <p className="text-center text-xs text-[var(--tc-muted)] py-6">Loading people...</p>
              ) : filteredInviteUsers.length === 0 ? (
                <p className="text-center text-xs text-[var(--tc-muted)] py-6">No matching users.</p>
              ) : (
                filteredInviteUsers.map((u) => {
                  const alreadyOnStage = (activeRoom.participantIds || []).includes(u.uid);
                  const alreadyInvited = (activeRoom.invitedUserIds || []).includes(u.uid);
                  return (
                    <div
                      key={u.uid}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-[var(--tc-surface-muted)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={u.displayName} photoUrl={u.photoUrl} size={32} />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{u.displayName}</div>
                          <div className="text-[10px] text-[var(--tc-muted)] truncate">@{u.username}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyOnStage || alreadyInvited}
                        onClick={() => handleInviteUser(u.uid)}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] disabled:opacity-50 shrink-0"
                      >
                        {alreadyOnStage ? 'On Stage' : alreadyInvited ? 'Invited' : 'Invite'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
