import React, { useEffect, useRef, useState } from 'react';
import { Radio, Plus, Send, Users, Square, Video, VideoOff, Mic, MicOff } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import type { LiveSessionItem } from '../types';
import { Avatar } from '../components/Avatar';

interface ChatMsg {
  sender: string;
  text: string;
  ts: string;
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
  const [presenceCount, setPresenceCount] = useState(1);

  const wsRef = useRef<WebSocket | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    apiFetch<{ sessions: LiveSessionItem[] }>('/api/live-sessions')
      .then((res) => setSessions(res.sessions || []))
      .catch(() => {});
  }, []);

  const stopMedia = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCameraOn(false);
  };

  useEffect(() => {
    return () => stopMedia();
  }, []);

  const enableCamera = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Camera is not available on this device.', 'error');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: micOn });
      stopMedia();
      streamRef.current = stream;
      setCameraOn(true);
      setTimeout(() => {
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      showToast('Camera permission denied. Showing your profile avatar instead.', 'info');
      setCameraOn(false);
    }
  };

  const toggleCamera = () => {
    if (cameraOn) {
      stopMedia();
    } else {
      enableCamera();
    }
  };

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
  };

  useEffect(() => {
    if (!activeRoom || !user) return;
    let cancelled = false;
    let socket: WebSocket | null = null;
    setChat([]);

    (async () => {
      let query = '';
      try {
        const ticketRes = await apiFetch<{ ticket?: string }>('/api/auth/ws-ticket', { method: 'POST' });
        if (ticketRes?.ticket) query = `?ticket=${encodeURIComponent(ticketRes.ticket)}`;
      } catch {
        // Fallback to HttpOnly cookie auth
      }
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws${query}`);
      socket = ws;
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join', roomId: activeRoom.id }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'presence') setPresenceCount(msg.count || 1);
          else if (msg.type === 'chat') {
            setChat((prev) => [...prev.slice(-49), { sender: msg.userName, text: msg.text, ts: msg.ts }]);
          }
        } catch {
          // ignore
        }
      };
    })();

    return () => {
      cancelled = true;
      socket?.close();
      wsRef.current = null;
    };
  }, [activeRoom, user]);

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
      if (startWithCamera) {
        enableCamera();
      } else {
        stopMedia();
      }
      showToast('Live room started!', 'success');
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
        setActiveRoom(null);
        stopMedia();
      }
      showToast('Live room ended.', 'info');
    } catch {
      // ignore
    }
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim() || !wsRef.current || wsRef.current.readyState !== 1) return;
    wsRef.current.send(JSON.stringify({ type: 'chat', text: msgText.trim() }));
    setMsgText('');
  };

  const isHost = !!user && !!activeRoom && activeRoom.hostId === user.uid;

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
            <p className="text-xs text-[var(--tc-muted)]">Go live with your camera or stay audio-only with your profile avatar.</p>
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

          <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-t border-[var(--tc-border)]">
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
              <span>{startWithCamera ? 'Start with Camera ON' : 'Camera OFF (Show Avatar)'}</span>
            </button>

            <button type="submit" className="tc-btn-primary px-5 py-2 text-xs font-bold">
              Start Room
            </button>
          </div>
        </form>
      )}

      {activeRoom && (
        <div className="tc-card overflow-hidden">
          <div className="px-4 py-3 bg-[var(--tc-accent-soft)] border-b border-[var(--tc-border)] flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="text-xs font-bold text-[var(--tc-accent)] flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 animate-pulse" /> LIVE · {activeRoom.sessionType.toUpperCase()}
              </div>
              <h3 className="font-display font-bold text-base">{activeRoom.title}</h3>
              <div className="text-[11px] text-[var(--tc-muted)]">Hosted by {activeRoom.hostName}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> {presenceCount}
              </span>
              {isHost && (
                <button
                  onClick={() => handleEnd(activeRoom.id)}
                  className="px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Square className="w-3 h-3" /> End
                </button>
              )}
              <button
                onClick={() => {
                  setActiveRoom(null);
                  stopMedia();
                }}
                className="tc-btn-ghost px-3 py-1.5 text-xs"
              >
                Leave
              </button>
            </div>
          </div>

          {/* Live Video Stage OR Host Profile Avatar when Camera is OFF */}
          <div className="relative bg-zinc-950 h-64 sm:h-80 flex items-center justify-center overflow-hidden">
            {cameraOn ? (
              <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            ) : (
              <div className="flex flex-col items-center gap-3 text-center px-6">
                <div className="relative">
                  <Avatar
                    name={isHost ? user?.displayName || activeRoom.hostName : activeRoom.hostName}
                    photoUrl={isHost ? user?.photoUrl : undefined}
                    size={96}
                    ring
                  />
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[9px] font-extrabold uppercase">
                    {isHost ? 'You' : 'Host'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  {isHost ? 'Camera is OFF — viewers see your profile avatar' : `${activeRoom.hostName} is live (audio mode)`}
                </p>
              </div>
            )}

            {/* Live Stage Controls */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/10">
              <button
                type="button"
                onClick={toggleCamera}
                className={`p-2 rounded-full transition ${
                  cameraOn ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]' : 'bg-white/15 text-white hover:bg-white/25'
                }`}
                title={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
              >
                {cameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={toggleMic}
                className={`p-2 rounded-full transition ${
                  micOn ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-red-500 text-white'
                }`}
                title={micOn ? 'Mute mic' : 'Unmute mic'}
                aria-label={micOn ? 'Mute mic' : 'Unmute mic'}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="h-52 overflow-y-auto p-4 space-y-2 border-t border-[var(--tc-border)]">
            {chat.length === 0 ? (
              <p className="text-xs text-[var(--tc-muted)] text-center py-6">Say hi to the room!</p>
            ) : (
              chat.map((m, i) => (
                <div key={i} className="text-xs">
                  <span className="font-bold text-[var(--tc-accent)] mr-1.5">{m.sender}:</span>
                  <span>{m.text}</span>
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {sessions.length === 0 ? (
          <div className="tc-card sm:col-span-2 p-8 text-center text-xs text-[var(--tc-muted)]">
            No live rooms open right now. Click Go Live to start one!
          </div>
        ) : (
          sessions.map((s) => (
            <div key={s.id} className="tc-card p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase text-[var(--tc-accent)]">{s.sessionType}</div>
                <div className="font-display font-bold text-sm truncate">{s.title}</div>
                <div className="text-[11px] text-[var(--tc-muted)]">by {s.hostName}</div>
              </div>
              <button
                onClick={() => setActiveRoom(s)}
                className="tc-btn-primary px-3.5 py-1.5 text-xs font-bold shrink-0"
              >
                Join
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
