import { useCallback, useEffect, useState } from 'react';
import { CircleDot, Crown, Gamepad2, Trophy, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { Avatar } from '../components/Avatar';
import { VibeBadge } from '../components/VibeBadge';
import { TacticalChessGame } from '../components/games/TacticalChessGame';
import { ConnectFourGame } from '../components/games/ConnectFourGame';
import { NeuralDriftGame } from '../components/games/NeuralDriftGame';

type GameTab = 'chess' | 'connect4' | 'neural_drift';

interface LeaderEntry {
  uid: string;
  displayName: string;
  username: string;
  photoUrl?: string;
  isVerified?: boolean;
  vibeScore: number;
  gamesPlayed: number;
  wins: number;
  gameVibeEarned: number;
  chessRating: number;
  connect4Wins?: number;
  driftBest: number;
}

export function GamesPage() {
  const { user, refreshProfile, showToast, openUserProfile } = useApp();
  const [tab, setTab] = useState<GameTab>('chess');
  const [leaders, setLeaders] = useState<LeaderEntry[]>([]);

  const loadLeaderboard = useCallback(() => {
    apiFetch<{ leaders: LeaderEntry[] }>('/api/games/leaderboard')
      .then((res) => setLeaders(res.leaders || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  const submitReward = useCallback(
    async (
      game: GameTab,
      outcome: 'win' | 'draw' | 'loss',
      score: number,
      difficulty?: string
    ) => {
      try {
        const res = await apiFetch<{ awarded: number; vibeScore: number; cooldown?: boolean }>(
          '/api/games/reward',
          {
            method: 'POST',
            body: JSON.stringify({ game, outcome, score, difficulty }),
          }
        );
        if (res.awarded > 0) {
          showToast(`+${res.awarded} vibeScore earned!`, 'success');
          await refreshProfile();
          loadLeaderboard();
        }
      } catch {
        // silent fallback
      }
    },
    [loadLeaderboard, refreshProfile, showToast]
  );

  const myStats = user?.gameStats;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Arena Header */}
      <div className="tc-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[var(--tc-accent)] text-[11px] font-bold uppercase tracking-wider">
            <Gamepad2 className="w-4 h-4" /> Competitive Arena
          </div>
          <h1 className="font-display text-2xl font-extrabold leading-tight">teenConn Games</h1>
          <p className="text-xs text-[var(--tc-muted)]">
            Clear, classic strategy &amp; reflex matches with modest vibeScore bonuses for winners.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">Chess Elo</div>
            <div className="font-mono font-extrabold text-base text-[var(--tc-accent)]">
              {myStats?.chessRating || 1200}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">4-in-a-Row Wins</div>
            <div className="font-mono font-extrabold text-base text-white">
              {(myStats?.connect4Wins || 0).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">Drift Best</div>
            <div className="font-mono font-extrabold text-base text-white">
              {(myStats?.driftBest || 0).toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* Game Selector Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-[var(--tc-border)] pb-2">
        {(
          [
            { id: 'chess', label: 'Tactical Chess', icon: Crown, note: 'vs AI Engine' },
            { id: 'connect4', label: 'Connect Four', icon: CircleDot, note: '4-in-a-Row AI' },
            { id: 'neural_drift', label: 'Neural Drift', icon: Zap, note: '60fps Arena' },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
                active
                  ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                  : 'bg-[var(--tc-surface)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)] border border-[var(--tc-border)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
              <span className={`text-[10px] ${active ? 'opacity-75' : 'text-[var(--tc-muted)]'}`}>
                · {item.note}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Game + Live Leaderboard */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_290px] gap-5 items-start">
        <div>
          {tab === 'chess' && (
            <TacticalChessGame
              onComplete={(outcome, score, difficulty) => submitReward('chess', outcome, score, difficulty)}
            />
          )}
          {tab === 'connect4' && (
            <ConnectFourGame
              onComplete={(outcome, score, difficulty) => submitReward('connect4', outcome, score, difficulty)}
            />
          )}
          {tab === 'neural_drift' && (
            <NeuralDriftGame onComplete={(outcome, score) => submitReward('neural_drift', outcome, score)} />
          )}
        </div>

        {/* Live Arena Leaderboard */}
        <aside className="tc-card p-4 space-y-3">
          <div className="flex items-center gap-2 font-display font-bold text-sm">
            <Trophy className="w-4 h-4 text-[var(--tc-accent)]" /> Arena Leaderboard
          </div>
          {leaders.length === 0 ? (
            <p className="text-xs text-[var(--tc-muted)]">Play a match to claim the #1 spot.</p>
          ) : (
            <div className="space-y-2">
              {leaders.map((entry, idx) => (
                <button
                  key={entry.uid}
                  type="button"
                  onClick={() => openUserProfile(entry.uid)}
                  className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)] border border-transparent transition text-left"
                >
                  <span
                    className={`w-5 text-center font-mono text-xs font-extrabold ${
                      idx === 0 ? 'text-[var(--tc-accent)]' : 'text-[var(--tc-muted)]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <Avatar name={entry.displayName} photoUrl={entry.photoUrl} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-xs font-bold truncate">
                      <span className="truncate">{entry.displayName}</span>
                      <VibeBadge vibeScore={entry.vibeScore} isVerified={entry.isVerified} size={12} />
                    </div>
                    <div className="text-[10px] text-[var(--tc-muted)] font-mono">
                      +{entry.gameVibeEarned} pts · Elo {entry.chessRating}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
