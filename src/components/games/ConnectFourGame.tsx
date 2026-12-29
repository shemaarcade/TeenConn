import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleDot, Cpu, RotateCcw, Trophy, Undo2 } from 'lucide-react';

type Difficulty = 'club' | 'tactical' | 'master';
type Cell = 0 | 1 | 2; // 0 = empty, 1 = player (lime), 2 = AI (coral)
type Board = Cell[][];

const ROWS = 6;
const COLS = 7;
const COL_ORDER = [3, 2, 4, 1, 5, 0, 6];

interface ConnectFourGameProps {
  onComplete: (outcome: 'win' | 'draw' | 'loss', score: number, difficulty: Difficulty) => void;
}

interface WinInfo {
  winner: 1 | 2;
  cells: Array<[number, number]>;
}

function emptyBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(0));
}

function cloneBoard(b: Board): Board {
  return b.map((row) => [...row]);
}

function dropRow(board: Board, col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

function findWinner(board: Board): WinInfo | null {
  const dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = board[r][c];
      if (p === 0) continue;
      for (const [dr, dc] of dirs) {
        const cells: Array<[number, number]> = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== p) break;
          cells.push([nr, nc]);
        }
        if (cells.length === 4) {
          return { winner: p as 1 | 2, cells };
        }
      }
    }
  }
  return null;
}

function isBoardFull(board: Board): boolean {
  return board[0].every((cell) => cell !== 0);
}

function scoreWindow(w: Cell[], player: Cell): number {
  const opp: Cell = player === 1 ? 2 : 1;
  let mine = 0;
  let theirs = 0;
  let empty = 0;
  for (const c of w) {
    if (c === player) mine++;
    else if (c === opp) theirs++;
    else empty++;
  }
  if (mine === 4) return 10000;
  if (mine === 3 && empty === 1) return 60;
  if (mine === 2 && empty === 2) return 10;
  if (theirs === 3 && empty === 1) return -85;
  return 0;
}

function evaluateBoard(board: Board, player: Cell): number {
  let score = 0;
  // Center column preference
  for (let r = 0; r < ROWS; r++) {
    if (board[r][3] === player) score += 8;
    else if (board[r][3] !== 0) score -= 6;
  }
  // Horizontal
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      score += scoreWindow([board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]], player);
    }
  }
  // Vertical
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r <= ROWS - 4; r++) {
      score += scoreWindow([board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]], player);
    }
  }
  // Diagonal down-right
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      score += scoreWindow(
        [board[r][c], board[r + 1][c + 1], board[r + 2][c + 2], board[r + 3][c + 3]],
        player
      );
    }
  }
  // Diagonal up-right
  for (let r = 3; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      score += scoreWindow(
        [board[r][c], board[r - 1][c + 1], board[r - 2][c + 2], board[r - 3][c + 3]],
        player
      );
    }
  }
  return score;
}

function minimax(
  board: Board,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean
): { col: number; score: number } {
  const win = findWinner(board);
  if (win) {
    return { col: -1, score: win.winner === 2 ? 100000 + depth : -100000 - depth };
  }
  const validCols = COL_ORDER.filter((c) => board[0][c] === 0);
  if (depth === 0 || validCols.length === 0) {
    return { col: -1, score: evaluateBoard(board, 2) };
  }

  let bestCol = validCols[0];
  if (maximizing) {
    let bestScore = -Infinity;
    for (const col of validCols) {
      const r = dropRow(board, col);
      board[r][col] = 2;
      const val = minimax(board, depth - 1, alpha, beta, false).score;
      board[r][col] = 0;
      if (val > bestScore) {
        bestScore = val;
        bestCol = col;
      }
      alpha = Math.max(alpha, bestScore);
      if (alpha >= beta) break;
    }
    return { col: bestCol, score: bestScore };
  } else {
    let bestScore = Infinity;
    for (const col of validCols) {
      const r = dropRow(board, col);
      board[r][col] = 1;
      const val = minimax(board, depth - 1, alpha, beta, true).score;
      board[r][col] = 0;
      if (val < bestScore) {
        bestScore = val;
        bestCol = col;
      }
      beta = Math.min(beta, bestScore);
      if (alpha >= beta) break;
    }
    return { col: bestCol, score: bestScore };
  }
}

function pickAiColumn(board: Board, difficulty: Difficulty): number {
  const validCols = COL_ORDER.filter((c) => board[0][c] === 0);
  if (validCols.length === 0) return -1;

  // Immediate win or block checks always feel crisp
  for (const col of validCols) {
    const r = dropRow(board, col);
    board[r][col] = 2;
    const win = findWinner(board);
    board[r][col] = 0;
    if (win?.winner === 2) return col;
  }
  if (difficulty !== 'club' || Math.random() < 0.7) {
    for (const col of validCols) {
      const r = dropRow(board, col);
      board[r][col] = 1;
      const win = findWinner(board);
      board[r][col] = 0;
      if (win?.winner === 1) return col;
    }
  }

  if (difficulty === 'club') {
    const scored = validCols.map((col) => {
      const r = dropRow(board, col);
      board[r][col] = 2;
      const s = evaluateBoard(board, 2) + (Math.random() * 40 - 20);
      board[r][col] = 0;
      return { col, s };
    });
    scored.sort((a, b) => b.s - a.s);
    return scored[0].col;
  }

  const depth = difficulty === 'master' ? 5 : 3;
  return minimax(cloneBoard(board), depth, -Infinity, Infinity, true).col;
}

export const ConnectFourGame: React.FC<ConnectFourGameProps> = ({ onComplete }) => {
  const [difficulty, setDifficulty] = useState<Difficulty>('tactical');
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [hoverCol, setHoverCol] = useState<number | null>(3);
  const [thinking, setThinking] = useState(false);
  const [lastMove, setLastMove] = useState<[number, number] | null>(null);
  const [snapshots, setSnapshots] = useState<Array<{ board: Board; lastMove: [number, number] | null }>>([]);
  const [winInfo, setWinInfo] = useState<WinInfo | null>(null);
  const [isDraw, setIsDraw] = useState(false);
  const [moveCount, setMoveCount] = useState(0);
  const [reported, setReported] = useState(false);

  const winSet = useMemo(() => {
    const s = new Set<string>();
    winInfo?.cells.forEach(([r, c]) => s.add(`${r}-${c}`));
    return s;
  }, [winInfo]);

  const finishMatch = useCallback(
    (outcome: 'win' | 'draw' | 'loss', moves: number) => {
      if (reported) return;
      setReported(true);
      onComplete(outcome, moves, difficulty);
    },
    [difficulty, onComplete, reported]
  );

  const resetGame = useCallback((nextDiff?: Difficulty) => {
    if (nextDiff) setDifficulty(nextDiff);
    setBoard(emptyBoard());
    setTurn(1);
    setHoverCol(3);
    setThinking(false);
    setLastMove(null);
    setSnapshots([]);
    setWinInfo(null);
    setIsDraw(false);
    setMoveCount(0);
    setReported(false);
  }, []);

  const handlePlayerDrop = (col: number) => {
    if (turn !== 1 || thinking || winInfo || isDraw) return;
    const row = dropRow(board, col);
    if (row === -1) return;

    const prevBoard = cloneBoard(board);
    const nextBoard = cloneBoard(board);
    nextBoard[row][col] = 1;
    const nextMoves = moveCount + 1;

    setSnapshots((prev) => [...prev, { board: prevBoard, lastMove }]);
    setBoard(nextBoard);
    setLastMove([row, col]);
    setMoveCount(nextMoves);

    const w = findWinner(nextBoard);
    if (w) {
      setWinInfo(w);
      finishMatch('win', nextMoves);
      return;
    }
    if (isBoardFull(nextBoard)) {
      setIsDraw(true);
      finishMatch('draw', nextMoves);
      return;
    }
    setTurn(2);
  };

  useEffect(() => {
    if (turn !== 2 || winInfo || isDraw) return;
    setThinking(true);
    const timer = window.setTimeout(() => {
      const col = pickAiColumn(board, difficulty);
      const row = col >= 0 ? dropRow(board, col) : -1;
      if (row >= 0) {
        const nextBoard = cloneBoard(board);
        nextBoard[row][col] = 2;
        const nextMoves = moveCount + 1;
        setBoard(nextBoard);
        setLastMove([row, col]);
        setMoveCount(nextMoves);
        const w = findWinner(nextBoard);
        if (w) {
          setWinInfo(w);
          finishMatch('loss', nextMoves);
        } else if (isBoardFull(nextBoard)) {
          setIsDraw(true);
          finishMatch('draw', nextMoves);
        } else {
          setTurn(1);
        }
      }
      setThinking(false);
    }, 340);
    return () => window.clearTimeout(timer);
  }, [board, difficulty, finishMatch, isDraw, moveCount, turn, winInfo]);

  const handleUndo = () => {
    if (thinking || snapshots.length === 0 || winInfo || isDraw) return;
    const last = snapshots[snapshots.length - 1];
    setBoard(last.board);
    setLastMove(last.lastMove);
    setSnapshots((prev) => prev.slice(0, -1));
    setMoveCount((m) => Math.max(0, m - 2));
    setTurn(1);
  };

  const previewRow = hoverCol !== null && turn === 1 && !winInfo && !isDraw ? dropRow(board, hoverCol) : -1;
  const gameOver = Boolean(winInfo) || isDraw;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4 items-start">
      <div className="tc-card p-4 sm:p-5 space-y-4">
        {/* Top Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-[var(--tc-surface-muted)] p-1 rounded-xl border border-[var(--tc-border)]">
            {(['club', 'tactical', 'master'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => resetGame(d)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold capitalize transition ${
                  difficulty === d
                    ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                    : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={snapshots.length === 0 || thinking || gameOver}
              className="tc-btn-ghost px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
            >
              <Undo2 className="w-3.5 h-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={() => resetGame()}
              className="tc-btn-ghost px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> New
            </button>
          </div>
        </div>

        {/* Turn Status */}
        <div className="flex items-center justify-between text-xs px-1">
          <div className="flex items-center gap-2 font-bold">
            <span
              className={`w-3 h-3 rounded-full ${
                winInfo
                  ? winInfo.winner === 1
                    ? 'bg-[#a3e635]'
                    : 'bg-[#f97316]'
                  : turn === 1
                  ? 'bg-[#a3e635] shadow-[0_0_8px_#a3e635]'
                  : 'bg-[#f97316] animate-pulse'
              }`}
            />
            <span>
              {winInfo
                ? winInfo.winner === 1
                  ? 'Four in a Row — Victory!'
                  : 'AI Connected Four — Defeat'
                : isDraw
                ? 'Board Full — Draw'
                : thinking
                ? 'AI is calculating...'
                : 'Your turn — drop a disc'}
            </span>
          </div>
          <span className="font-mono text-[11px] text-[var(--tc-muted)] flex items-center gap-1">
            <Cpu className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> {difficulty}
          </span>
        </div>

        {/* 7x6 Tactical Connect Four Board */}
        <div className="relative w-full max-w-[540px] mx-auto select-none">
          {/* Column Drop Indicator Row */}
          <div className="grid grid-cols-7 gap-2 px-3 pb-2 h-8">
            {Array.from({ length: COLS }).map((_, c) => {
              const show = hoverCol === c && turn === 1 && !gameOver && board[0][c] === 0;
              return (
                <div key={c} className="flex items-center justify-center">
                  <div
                    className={`w-5 h-5 rounded-full bg-[#a3e635] shadow-[0_0_12px_rgba(163,230,53,0.75)] transition-opacity ${
                      show ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {/* Grid Rack */}
          <div
            className="rounded-3xl bg-[#10180d] border-2 border-[#2a3922] p-2.5 sm:p-3 shadow-2xl"
            onMouseLeave={() => setHoverCol(null)}
          >
            <div className="grid grid-cols-7 gap-2 sm:gap-2.5">
              {board.map((row, r) =>
                row.map((cell, c) => {
                  const isWinCell = winSet.has(`${r}-${c}`);
                  const isLast = lastMove?.[0] === r && lastMove?.[1] === c;
                  const isPreview = r === previewRow && c === hoverCol && cell === 0;
                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      onMouseEnter={() => setHoverCol(c)}
                      onFocus={() => setHoverCol(c)}
                      onClick={() => handlePlayerDrop(c)}
                      disabled={thinking || gameOver || board[0][c] !== 0}
                      aria-label={`Drop disc in column ${c + 1}`}
                      className={`aspect-square rounded-full relative flex items-center justify-center transition-transform focus:outline-none ${
                        cell === 0
                          ? 'bg-[#070b06] border border-[#1f2b18] hover:border-[#a3e635]/40'
                          : ''
                      } ${isWinCell ? 'scale-105 z-10' : ''}`}
                    >
                      {cell === 1 && (
                        <span
                          className={`w-full h-full rounded-full bg-gradient-to-br from-[#bef264] via-[#a3e635] to-[#65a30d] transition-all duration-200 ${
                            isWinCell
                              ? 'ring-4 ring-white shadow-[0_0_24px_rgba(163,230,53,0.95)]'
                              : isLast
                              ? 'ring-2 ring-white/80 shadow-[0_0_12px_rgba(163,230,53,0.65)]'
                              : 'shadow-[inset_0_-3px_6px_rgba(0,0,0,0.35)]'
                          }`}
                        />
                      )}
                      {cell === 2 && (
                        <span
                          className={`w-full h-full rounded-full bg-gradient-to-br from-[#fdba74] via-[#f97316] to-[#c2410c] transition-all duration-200 ${
                            isWinCell
                              ? 'ring-4 ring-white shadow-[0_0_24px_rgba(249,115,22,0.95)]'
                              : isLast
                              ? 'ring-2 ring-white/80 shadow-[0_0_12px_rgba(249,115,22,0.65)]'
                              : 'shadow-[inset_0_-3px_6px_rgba(0,0,0,0.35)]'
                          }`}
                        />
                      )}
                      {isPreview && (
                        <span className="w-[70%] h-[70%] rounded-full border-2 border-dashed border-[#a3e635]/60" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {gameOver && (
            <div className="mt-4 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-accent)]/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-6 h-6 text-[var(--tc-accent)] shrink-0" />
                <div>
                  <div className="font-display font-extrabold text-sm">
                    {winInfo
                      ? winInfo.winner === 1
                        ? 'You won!'
                        : 'AI won this round.'
                      : 'Match ended in a draw.'}
                  </div>
                  <div className="text-[11px] text-[var(--tc-muted)]">
                    Finished in {moveCount} moves · {difficulty} difficulty
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => resetGame()}
                className="tc-btn-primary px-5 py-2 text-xs font-extrabold"
              >
                Play Rematch
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Side Info Panel */}
      <div className="tc-card p-4 space-y-4">
        <div className="flex items-center gap-2 font-display font-bold text-sm">
          <CircleDot className="w-4 h-4 text-[var(--tc-accent)]" /> Connect Four
        </div>

        <p className="text-xs text-[var(--tc-muted)] leading-relaxed">
          Tap any column to drop your glowing lime disc. Connect <strong className="text-white">4 in a row</strong> vertically, horizontally, or diagonally before the AI does.
        </p>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between p-2 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)]">
            <span className="flex items-center gap-2 font-semibold">
              <span className="w-3.5 h-3.5 rounded-full bg-[#a3e635]" /> You
            </span>
            <span className="font-mono text-[11px] text-[var(--tc-muted)]">First Move</span>
          </div>
          <div className="flex items-center justify-between p-2 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)]">
            <span className="flex items-center gap-2 font-semibold">
              <span className="w-3.5 h-3.5 rounded-full bg-[#f97316]" /> teenConn AI
            </span>
            <span className="font-mono text-[11px] text-[var(--tc-muted)] capitalize">{difficulty}</span>
          </div>
        </div>

        <div className="text-[11px] text-[var(--tc-muted)] border-t border-[var(--tc-border)] pt-3 space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/80 mb-1">Modest Rewards</div>
          <div><strong className="text-[var(--tc-accent)]">+6 vibeScore</strong> — Defeat Master AI</div>
          <div><strong className="text-[var(--tc-accent)]">+4 vibeScore</strong> — Defeat Tactical AI</div>
          <div><strong className="text-[var(--tc-accent)]">+2 vibeScore</strong> — Defeat Club AI</div>
          <div><strong className="text-[var(--tc-accent)]">+1 vibeScore</strong> — Draw</div>
        </div>
      </div>
    </div>
  );
};
