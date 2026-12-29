import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, RotateCcw, Undo2, Trophy, Cpu } from 'lucide-react';

type PieceColor = 'w' | 'b';
type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
interface Piece {
  c: PieceColor;
  t: PieceType;
}
type Board = (Piece | null)[][];
interface Move {
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  capture?: Piece | null;
  castle?: 'K' | 'Q' | 'k' | 'q';
  promo?: PieceType;
}
interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}
interface GameState {
  board: Board;
  turn: PieceColor;
  castling: CastlingRights;
  history: string[];
  capturedW: Piece[];
  capturedB: Piece[];
}

const PIECE_VAL: Record<PieceType, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const FILES = 'abcdefgh';

// Simple center-control positional bonus table (for white, flipped for black)
const CENTER_BONUS = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [5, 8, 8, 12, 12, 8, 8, 5],
  [5, 10, 18, 22, 22, 18, 10, 5],
  [5, 12, 22, 30, 30, 22, 12, 5],
  [5, 12, 22, 30, 30, 22, 12, 5],
  [5, 10, 18, 22, 22, 18, 10, 5],
  [5, 8, 8, 12, 12, 8, 8, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

function createInitialBoard(): Board {
  const back: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: Board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let c = 0; c < 8; c++) {
    board[0][c] = { c: 'b', t: back[c] };
    board[1][c] = { c: 'b', t: 'p' };
    board[6][c] = { c: 'w', t: 'p' };
    board[7][c] = { c: 'w', t: back[c] };
  }
  return board;
}

function cloneBoard(b: Board): Board {
  return b.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function isInside(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function isSquareAttacked(board: Board, tr: number, tc: number, byColor: PieceColor): boolean {
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = tr + pawnDir;
    const pc = tc + dc;
    if (isInside(pr, pc) && board[pr][pc]?.c === byColor && board[pr][pc]?.t === 'p') return true;
  }
  const knightD = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightD) {
    const nr = tr + dr, nc = tc + dc;
    if (isInside(nr, nc) && board[nr][nc]?.c === byColor && board[nr][nc]?.t === 'n') return true;
  }
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = tr + dr, kc = tc + dc;
      if (isInside(kr, kc) && board[kr][kc]?.c === byColor && board[kr][kc]?.t === 'k') return true;
    }
  }
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let r = tr + dr, c = tc + dc;
    while (isInside(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.c === byColor && (p.t === 'r' || p.t === 'q')) return true;
        break;
      }
      r += dr; c += dc;
    }
  }
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = tr + dr, c = tc + dc;
    while (isInside(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.c === byColor && (p.t === 'b' || p.t === 'q')) return true;
        break;
      }
      r += dr; c += dc;
    }
  }
  return false;
}

function findKing(board: Board, color: PieceColor): [number, number] | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.c === color && board[r][c]?.t === 'k') return [r, c];
    }
  }
  return null;
}

function applyMoveRaw(board: Board, m: Move): Board {
  const nb = cloneBoard(board);
  const piece = nb[m.fr][m.fc];
  if (!piece) return nb;
  nb[m.fr][m.fc] = null;
  nb[m.tr][m.tc] = m.promo ? { c: piece.c, t: m.promo } : piece;
  if (m.castle === 'K') { nb[7][7] = null; nb[7][5] = { c: 'w', t: 'r' }; }
  if (m.castle === 'Q') { nb[7][0] = null; nb[7][3] = { c: 'w', t: 'r' }; }
  if (m.castle === 'k') { nb[0][7] = null; nb[0][5] = { c: 'b', t: 'r' }; }
  if (m.castle === 'q') { nb[0][0] = null; nb[0][3] = { c: 'b', t: 'r' }; }
  return nb;
}

function generateLegalMoves(board: Board, color: PieceColor, castling: CastlingRights): Move[] {
  const pseudo: Move[] = [];
  const opp: PieceColor = color === 'w' ? 'b' : 'w';

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.c !== color) continue;

      if (p.t === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;
        const nr = r + dir;
        if (isInside(nr, c) && !board[nr][c]) {
          pseudo.push({ fr: r, fc: c, tr: nr, tc: c, promo: nr === promoRow ? 'q' : undefined });
          if (r === startRow && !board[r + dir * 2][c]) {
            pseudo.push({ fr: r, fc: c, tr: r + dir * 2, tc: c });
          }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (isInside(nr, nc) && board[nr][nc]?.c === opp) {
            pseudo.push({ fr: r, fc: c, tr: nr, tc: nc, capture: board[nr][nc], promo: nr === promoRow ? 'q' : undefined });
          }
        }
      } else if (p.t === 'n') {
        const d = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
        for (const [dr, dc] of d) {
          const nr = r + dr, nc = c + dc;
          if (isInside(nr, nc) && board[nr][nc]?.c !== color) {
            pseudo.push({ fr: r, fc: c, tr: nr, tc: nc, capture: board[nr][nc] });
          }
        }
      } else if (p.t === 'b' || p.t === 'r' || p.t === 'q') {
        const dirs: number[][] = [];
        if (p.t === 'r' || p.t === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        if (p.t === 'b' || p.t === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        for (const [dr, dc] of dirs) {
          let nr = r + dr, nc = c + dc;
          while (isInside(nr, nc)) {
            const target = board[nr][nc];
            if (!target) {
              pseudo.push({ fr: r, fc: c, tr: nr, tc: nc });
            } else {
              if (target.c === opp) pseudo.push({ fr: r, fc: c, tr: nr, tc: nc, capture: target });
              break;
            }
            nr += dr; nc += dc;
          }
        }
      } else if (p.t === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr, nc = c + dc;
            if (isInside(nr, nc) && board[nr][nc]?.c !== color) {
              pseudo.push({ fr: r, fc: c, tr: nr, tc: nc, capture: board[nr][nc] });
            }
          }
        }
        if (color === 'w' && r === 7 && c === 4 && !isSquareAttacked(board, 7, 4, 'b')) {
          if (castling.wK && !board[7][5] && !board[7][6] && board[7][7]?.t === 'r' && !isSquareAttacked(board, 7, 5, 'b') && !isSquareAttacked(board, 7, 6, 'b')) {
            pseudo.push({ fr: 7, fc: 4, tr: 7, tc: 6, castle: 'K' });
          }
          if (castling.wQ && !board[7][3] && !board[7][2] && !board[7][1] && board[7][0]?.t === 'r' && !isSquareAttacked(board, 7, 3, 'b') && !isSquareAttacked(board, 7, 2, 'b')) {
            pseudo.push({ fr: 7, fc: 4, tr: 7, tc: 2, castle: 'Q' });
          }
        }
        if (color === 'b' && r === 0 && c === 4 && !isSquareAttacked(board, 0, 4, 'w')) {
          if (castling.bK && !board[0][5] && !board[0][6] && board[0][7]?.t === 'r' && !isSquareAttacked(board, 0, 5, 'w') && !isSquareAttacked(board, 0, 6, 'w')) {
            pseudo.push({ fr: 0, fc: 4, tr: 0, tc: 6, castle: 'k' });
          }
          if (castling.bQ && !board[0][3] && !board[0][2] && !board[0][1] && board[0][0]?.t === 'r' && !isSquareAttacked(board, 0, 3, 'w') && !isSquareAttacked(board, 0, 2, 'w')) {
            pseudo.push({ fr: 0, fc: 4, tr: 0, tc: 2, castle: 'q' });
          }
        }
      }
    }
  }

  return pseudo.filter((m) => {
    const nb = applyMoveRaw(board, m);
    const kp = findKing(nb, color);
    return kp ? !isSquareAttacked(nb, kp[0], kp[1], opp) : false;
  });
}

function evaluateBoard(board: Board): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      let val = PIECE_VAL[p.t];
      if (p.t !== 'k') {
        val += CENTER_BONUS[r][c];
      }
      if (p.t === 'p') {
        val += p.c === 'w' ? (6 - r) * 8 : (r - 1) * 8;
      }
      score += p.c === 'w' ? val : -val;
    }
  }
  return score;
}

function minimax(
  board: Board,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  castling: CastlingRights
): number {
  const color: PieceColor = maximizing ? 'w' : 'b';
  const moves = generateLegalMoves(board, color, castling);
  if (moves.length === 0) {
    const kp = findKing(board, color);
    if (kp && isSquareAttacked(board, kp[0], kp[1], maximizing ? 'b' : 'w')) {
      return maximizing ? -99999 - depth : 99999 + depth;
    }
    return 0;
  }
  if (depth === 0) return evaluateBoard(board);

  // Move ordering: captures first for fast alpha-beta pruning
  moves.sort((a, b) => (b.capture ? PIECE_VAL[b.capture.t] : 0) - (a.capture ? PIECE_VAL[a.capture.t] : 0));

  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      const val = minimax(applyMoveRaw(board, m), depth - 1, alpha, beta, false, updateCastling(castling, m, board[m.fr][m.fc]));
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      const val = minimax(applyMoveRaw(board, m), depth - 1, alpha, beta, true, updateCastling(castling, m, board[m.fr][m.fc]));
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function updateCastling(rights: CastlingRights, m: Move, piece: Piece | null): CastlingRights {
  const next = { ...rights };
  if (piece?.t === 'k' && piece.c === 'w') { next.wK = false; next.wQ = false; }
  if (piece?.t === 'k' && piece.c === 'b') { next.bK = false; next.bQ = false; }
  if (m.fr === 7 && m.fc === 7) next.wK = false;
  if (m.fr === 7 && m.fc === 0) next.wQ = false;
  if (m.fr === 0 && m.fc === 7) next.bK = false;
  if (m.fr === 0 && m.fc === 0) next.bQ = false;
  if (m.tr === 7 && m.tc === 7) next.wK = false;
  if (m.tr === 7 && m.tc === 0) next.wQ = false;
  if (m.tr === 0 && m.tc === 7) next.bK = false;
  if (m.tr === 0 && m.tc === 0) next.bQ = false;
  return next;
}

function formatMove(m: Move, piece: Piece): string {
  if (m.castle === 'K' || m.castle === 'k') return 'O-O';
  if (m.castle === 'Q' || m.castle === 'q') return 'O-O-O';
  const sym = piece.t === 'p' ? '' : piece.t.toUpperCase();
  const cap = m.capture ? 'x' : '';
  const fromFile = piece.t === 'p' && m.capture ? FILES[m.fc] : '';
  const promo = m.promo ? `=${m.promo.toUpperCase()}` : '';
  return `${sym}${fromFile}${cap}${FILES[m.tc]}${8 - m.tr}${promo}`;
}

function PieceSVG({ piece }: { piece: Piece }) {
  const fill = piece.c === 'w' ? '#f4fbe6' : '#10140d';
  const stroke = piece.c === 'w' ? '#1c2614' : '#a3e635';
  const detail = piece.c === 'w' ? '#65a30d' : '#a3e635';

  return (
    <svg viewBox="0 0 48 48" className="w-[82%] h-[82%] drop-shadow-[0_3px_6px_rgba(0,0,0,0.55)] select-none pointer-events-none">
      {piece.t === 'p' && (
        <g fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round">
          <circle cx="24" cy="14" r="6.5" />
          <path d="M18 22h12l2 10H16l2-10z" />
          <rect x="13" y="34" width="22" height="5" rx="2" />
        </g>
      )}
      {piece.t === 'r' && (
        <g fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round">
          <path d="M13 10h4v5h4v-5h6v5h4v-5h4v9l-3 3v12H16V22l-3-3v-9z" />
          <rect x="12" y="34" width="24" height="5" rx="2" />
        </g>
      )}
      {piece.t === 'n' && (
        <g fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round">
          <path d="M16 34l1-11-5-2 4-10 7-3 8 6-2 10 4 10H16z" />
          <circle cx="22" cy="16" r="1.5" fill={detail} stroke="none" />
          <rect x="12" y="34" width="24" height="5" rx="2" />
        </g>
      )}
      {piece.t === 'b' && (
        <g fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round">
          <circle cx="24" cy="9" r="3" />
          <path d="M24 12c-5 4-8 10-6 18h12c2-8-1-14-6-18z" />
          <line x1="21" y1="20" x2="27" y2="26" stroke={detail} strokeWidth="2" />
          <rect x="13" y="34" width="22" height="5" rx="2" />
        </g>
      )}
      {piece.t === 'q' && (
        <g fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round">
          <path d="M10 15l6 10 8-14 8 14 6-10-3 19H13l-3-19z" />
          <circle cx="10" cy="13" r="2.2" fill={detail} stroke="none" />
          <circle cx="24" cy="9" r="2.4" fill={detail} stroke="none" />
          <circle cx="38" cy="13" r="2.2" fill={detail} stroke="none" />
          <rect x="12" y="34" width="24" height="5" rx="2" />
        </g>
      )}
      {piece.t === 'k' && (
        <g fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round">
          <path d="M24 6v8M20 10h8" stroke={detail} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M13 21c0-5 5-7 11-7s11 2 11 7l-3 13H16l-3-13z" />
          <rect x="12" y="34" width="24" height="5" rx="2" />
        </g>
      )}
    </svg>
  );
}

interface TacticalChessGameProps {
  onComplete: (outcome: 'win' | 'draw' | 'loss', score: number, difficulty: string) => void;
}

export const TacticalChessGame: React.FC<TacticalChessGameProps> = ({ onComplete }) => {
  const [difficulty, setDifficulty] = useState<'club' | 'tactical' | 'master'>('tactical');
  const [state, setState] = useState<GameState>(() => ({
    board: createInitialBoard(),
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    history: [],
    capturedW: [],
    capturedB: [],
  }));
  const [undoStack, setUndoStack] = useState<GameState[]>([]);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [lastMove, setLastMove] = useState<[number, number, number, number] | null>(null);
  const [thinking, setThinking] = useState(false);
  const [result, setResult] = useState<'win' | 'draw' | 'loss' | null>(null);
  const [reported, setReported] = useState(false);

  const legalMoves = useMemo(
    () => generateLegalMoves(state.board, state.turn, state.castling),
    [state.board, state.turn, state.castling]
  );

  const inCheckKing = useMemo(() => {
    const opp: PieceColor = state.turn === 'w' ? 'b' : 'w';
    const kp = findKing(state.board, state.turn);
    return kp && isSquareAttacked(state.board, kp[0], kp[1], opp) ? kp : null;
  }, [state.board, state.turn]);

  const evalScore = useMemo(() => evaluateBoard(state.board), [state.board]);
  const whiteEvalPct = Math.max(6, Math.min(94, 50 + evalScore / 22));

  const finishGame = useCallback(
    (outcome: 'win' | 'draw' | 'loss') => {
      setResult(outcome);
      if (!reported) {
        setReported(true);
        const captures = state.capturedB.length;
        onComplete(outcome, captures, difficulty);
      }
    },
    [difficulty, onComplete, reported, state.capturedB.length]
  );

  // Detect checkmate / stalemate
  useEffect(() => {
    if (result) return;
    if (legalMoves.length === 0) {
      if (inCheckKing) {
        finishGame(state.turn === 'w' ? 'loss' : 'win');
      } else {
        finishGame('draw');
      }
    }
  }, [legalMoves.length, inCheckKing, state.turn, result, finishGame]);

  // AI Black turn
  useEffect(() => {
    if (state.turn !== 'b' || result) return;
    setThinking(true);
    const timer = window.setTimeout(() => {
      const moves = generateLegalMoves(state.board, 'b', state.castling);
      if (moves.length === 0) {
        setThinking(false);
        return;
      }
      const depth = difficulty === 'master' ? 3 : difficulty === 'tactical' ? 2 : 1;
      let bestMove = moves[0];
      let bestScore = Infinity;

      const shuffled = [...moves].sort(() => Math.random() - 0.5);
      for (const m of shuffled) {
        const nb = applyMoveRaw(state.board, m);
        const nc = updateCastling(state.castling, m, state.board[m.fr][m.fc]);
        let score = minimax(nb, depth - 1, -Infinity, Infinity, true, nc);
        if (difficulty === 'club') score += (Math.random() - 0.5) * 140;
        if (score < bestScore) {
          bestScore = score;
          bestMove = m;
        }
      }
      const movedPiece = state.board[bestMove.fr][bestMove.fc]!;
      const nextBoard = applyMoveRaw(state.board, bestMove);
      setState((prev) => ({
        board: nextBoard,
        turn: 'w',
        castling: updateCastling(prev.castling, bestMove, movedPiece),
        history: [...prev.history, formatMove(bestMove, movedPiece)],
        capturedW: bestMove.capture ? [...prev.capturedW, bestMove.capture] : prev.capturedW,
        capturedB: prev.capturedB,
      }));
      setLastMove([bestMove.fr, bestMove.fc, bestMove.tr, bestMove.tc]);
      setThinking(false);
    }, 260);
    return () => clearTimeout(timer);
  }, [state.turn, state.board, state.castling, difficulty, result]);

  const handleSquareClick = (r: number, c: number) => {
    if (state.turn !== 'w' || thinking || result) return;
    const targetPiece = state.board[r][c];
    if (selected) {
      const move = legalMoves.find((m) => m.fr === selected[0] && m.fc === selected[1] && m.tr === r && m.tc === c);
      if (move) {
        const movedPiece = state.board[move.fr][move.fc]!;
        setUndoStack((s) => [...s.slice(-15), state]);
        setState((prev) => ({
          board: applyMoveRaw(prev.board, move),
          turn: 'b',
          castling: updateCastling(prev.castling, move, movedPiece),
          history: [...prev.history, formatMove(move, movedPiece)],
          capturedW: prev.capturedW,
          capturedB: move.capture ? [...prev.capturedB, move.capture] : prev.capturedB,
        }));
        setLastMove([move.fr, move.fc, move.tr, move.tc]);
        setSelected(null);
        return;
      }
    }
    if (targetPiece?.c === 'w') setSelected([r, c]);
    else setSelected(null);
  };

  const resetGame = (newDiff?: 'club' | 'tactical' | 'master') => {
    if (newDiff) setDifficulty(newDiff);
    setState({
      board: createInitialBoard(),
      turn: 'w',
      castling: { wK: true, wQ: true, bK: true, bQ: true },
      history: [],
      capturedW: [],
      capturedB: [],
    });
    setUndoStack([]);
    setSelected(null);
    setLastMove(null);
    setResult(null);
    setReported(false);
    setThinking(false);
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || thinking) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setState(prev);
    setSelected(null);
    setLastMove(null);
    setResult(null);
  };

  const selectedTargets = useMemo(
    () =>
      selected
        ? legalMoves.filter((m) => m.fr === selected[0] && m.fc === selected[1])
        : [],
    [selected, legalMoves]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,520px)_1fr] gap-5 items-start">
      <div className="space-y-3">
        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)]">
            {(['club', 'tactical', 'master'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => resetGame(lvl)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition ${
                  difficulty === lvl
                    ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                    : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0 || thinking}
              className="tc-btn-ghost px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 disabled:opacity-40"
              title="Undo move"
            >
              <Undo2 className="w-3.5 h-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={() => resetGame()}
              className="tc-btn-ghost px-2.5 py-1.5 text-xs font-bold flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> New
            </button>
          </div>
        </div>

        {/* Evaluation Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--tc-muted)]">
            <span className="inline-flex items-center gap-1">
              <Cpu className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
              {thinking ? 'Engine calculating…' : state.turn === 'w' ? 'Your turn (White)' : 'Black to move'}
            </span>
            <span className="font-mono text-[var(--tc-accent)]">
              {evalScore >= 0 ? `+${(evalScore / 100).toFixed(1)}` : (evalScore / 100).toFixed(1)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-zinc-900 border border-[var(--tc-border)] overflow-hidden">
            <div
              className="h-full bg-[var(--tc-accent)] transition-all duration-300"
              style={{ width: `${whiteEvalPct}%` }}
            />
          </div>
        </div>

        {/* Chess Board */}
        <div className="relative aspect-square w-full rounded-2xl overflow-hidden border-2 border-[var(--tc-border)] shadow-2xl grid grid-cols-8 grid-rows-8">
          {state.board.map((row, r) =>
            row.map((piece, c) => {
              const light = (r + c) % 2 === 0;
              const isSel = selected?.[0] === r && selected?.[1] === c;
              const isTarget = selectedTargets.some((m) => m.tr === r && m.tc === c);
              const isLast =
                lastMove && ((lastMove[0] === r && lastMove[1] === c) || (lastMove[2] === r && lastMove[3] === c));
              const isCheck = inCheckKing && inCheckKing[0] === r && inCheckKing[1] === c;

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => handleSquareClick(r, c)}
                  className={`relative flex items-center justify-center transition-colors focus:outline-none ${
                    isCheck
                      ? 'bg-red-600/80'
                      : isSel
                      ? 'bg-[#a3e635]/55'
                      : isLast
                      ? light
                        ? 'bg-[#5c7822]'
                        : 'bg-[#3c4f16]'
                      : light
                      ? 'bg-[#2a3323]'
                      : 'bg-[#141a10]'
                  }`}
                >
                  {c === 0 && (
                    <span className="absolute top-0.5 left-1 text-[9px] font-mono text-white/35 select-none">
                      {8 - r}
                    </span>
                  )}
                  {r === 7 && (
                    <span className="absolute bottom-0.5 right-1 text-[9px] font-mono text-white/35 select-none">
                      {FILES[c]}
                    </span>
                  )}
                  {piece && <PieceSVG piece={piece} />}
                  {isTarget && !piece && (
                    <span className="w-3 h-3 rounded-full bg-[var(--tc-accent)]/75 shadow-[0_0_8px_#a3e635]" />
                  )}
                  {isTarget && piece && (
                    <span className="absolute inset-1 rounded-full border-2 border-[var(--tc-accent)] pointer-events-none" />
                  )}
                </button>
              );
            })
          )}

          {result && (
            <div className="absolute inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-3">
              <Trophy className="w-12 h-12 text-[var(--tc-accent)]" />
              <h3 className="font-display text-2xl font-extrabold text-white">
                {result === 'win' ? 'Checkmate — Victory!' : result === 'draw' ? 'Stalemate — Draw' : 'Checkmate — Defeat'}
              </h3>
              <p className="text-xs text-[var(--tc-muted)]">
                Difficulty: <span className="capitalize text-white font-bold">{difficulty}</span> · vibeScore awarded to your profile.
              </p>
              <button
                type="button"
                onClick={() => resetGame()}
                className="tc-btn-primary px-6 py-2.5 text-xs font-extrabold"
              >
                Play Rematch
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tactical Side Panel */}
      <div className="tc-card p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-bold text-sm">
            <Crown className="w-4 h-4 text-[var(--tc-accent)]" /> Tactical Log
          </div>
          <span className="text-[11px] font-mono text-[var(--tc-muted)]">
            {Math.ceil(state.history.length / 2)} moves
          </span>
        </div>

        <div className="space-y-2 text-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">
            Captured by You
          </div>
          <div className="min-h-[28px] flex flex-wrap gap-1 items-center">
            {state.capturedB.length === 0 ? (
              <span className="text-[11px] text-[var(--tc-muted)]">None yet</span>
            ) : (
              state.capturedB.map((p, i) => (
                <div key={i} className="w-6 h-6">
                  <PieceSVG piece={p} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">
            Move History
          </div>
          <div className="max-h-60 overflow-y-auto rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-2.5 font-mono text-[11px] grid grid-cols-2 gap-x-3 gap-y-1">
            {state.history.length === 0 ? (
              <span className="col-span-2 text-[var(--tc-muted)] font-sans text-xs">
                Select any White piece to open the match.
              </span>
            ) : (
              state.history.map((mv, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  {i % 2 === 0 && (
                    <span className="text-[var(--tc-muted)] w-5">{Math.floor(i / 2) + 1}.</span>
                  )}
                  <span className={i % 2 === 0 ? 'text-white font-semibold' : 'text-[var(--tc-accent)]'}>
                    {mv}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="text-[11px] text-[var(--tc-muted)] border-t border-[var(--tc-border)] pt-3 space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/80 mb-1">Modest Rewards</div>
          <div><strong className="text-[var(--tc-accent)]">+9 vibeScore</strong> — Defeat Master AI</div>
          <div><strong className="text-[var(--tc-accent)]">+6 vibeScore</strong> — Defeat Tactical AI</div>
          <div><strong className="text-[var(--tc-accent)]">+4 vibeScore</strong> — Defeat Club AI</div>
        </div>
      </div>
    </div>
  );
};
