import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Shield, Zap } from 'lucide-react';

interface NeuralDriftGameProps {
  onComplete: (outcome: 'win' | 'loss', score: number) => void;
}

interface Hazard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  spin: number;
  grazed: boolean;
}

interface CoreNode {
  x: number;
  y: number;
  r: number;
  pulse: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

export const NeuralDriftGame: React.FC<NeuralDriftGameProps> = ({ onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [best, setBest] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('tc_neural_drift_best')) || 0;
    } catch {
      return 0;
    }
  });
  const [multiplier, setMultiplier] = useState(1);
  const [shieldPct, setShieldPct] = useState(100);

  const stateRef = useRef({
    px: 0.5,
    py: 0.72,
    tx: 0.5,
    ty: 0.72,
    keys: new Set<string>(),
    hazards: [] as Hazard[],
    nodes: [] as CoreNode[],
    particles: [] as Particle[],
    trail: [] as Array<{ x: number; y: number }>,
    score: 0,
    mult: 1,
    shield: 100,
    empWave: 0,
    elapsed: 0,
    spawnTimer: 0,
    nodeTimer: 0,
    running: false,
  });

  const triggerEmp = () => {
    const s = stateRef.current;
    if (!s.running || s.shield < 100) return;
    s.shield = 0;
    s.empWave = 1;
    setShieldPct(0);
    // Clear hazards near player with particle bursts
    const canvas = canvasRef.current;
    const w = canvas?.width || 600;
    const h = canvas?.height || 420;
    const px = s.px * w;
    const py = s.py * h;
    s.hazards = s.hazards.filter((hz) => {
      const dist = Math.hypot(hz.x - px, hz.y - py);
      if (dist < 220) {
        s.score += 35 * s.mult;
        for (let i = 0; i < 10; i++) {
          const ang = (Math.PI * 2 * i) / 10;
          s.particles.push({
            x: hz.x,
            y: hz.y,
            vx: Math.cos(ang) * (80 + Math.random() * 140),
            vy: Math.sin(ang) * (80 + Math.random() * 140),
            life: 1,
            color: '#a3e635',
            size: 3,
          });
        }
        return false;
      }
      return true;
    });
  };

  const startGame = () => {
    const s = stateRef.current;
    s.px = 0.5;
    s.py = 0.72;
    s.tx = 0.5;
    s.ty = 0.72;
    s.hazards = [];
    s.nodes = [];
    s.particles = [];
    s.trail = [];
    s.score = 0;
    s.mult = 1;
    s.shield = 100;
    s.empWave = 0;
    s.elapsed = 0;
    s.spawnTimer = 0.3;
    s.nodeTimer = 0.6;
    s.running = true;
    setScore(0);
    setMultiplier(1);
    setShieldPct(100);
    setPhase('playing');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        if (stateRef.current.running) {
          e.preventDefault();
          triggerEmp();
        }
        return;
      }
      stateRef.current.keys.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      stateRef.current.keys.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTs = performance.now();
    let uiTick = 0;

    const loop = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      const w = canvas.width;
      const h = canvas.height;
      const s = stateRef.current;

      // Clear & draw subtle perspective tactical grid
      ctx.fillStyle = '#050804';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(163, 230, 53, 0.08)';
      ctx.lineWidth = 1;
      const gridStep = 40;
      const offsetY = (ts * 0.06) % gridStep;
      for (let x = 0; x < w; x += gridStep) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = offsetY; y < h; y += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      if (s.running) {
        s.elapsed += dt;
        const difficultyFactor = 1 + Math.min(2.6, s.elapsed * 0.055);

        // Keyboard steering
        const kSpeed = 0.72 * dt;
        if (s.keys.has('arrowleft') || s.keys.has('a')) s.tx -= kSpeed;
        if (s.keys.has('arrowright') || s.keys.has('d')) s.tx += kSpeed;
        if (s.keys.has('arrowup') || s.keys.has('w')) s.ty -= kSpeed;
        if (s.keys.has('arrowdown') || s.keys.has('s')) s.ty += kSpeed;
        s.tx = Math.max(0.04, Math.min(0.96, s.tx));
        s.ty = Math.max(0.06, Math.min(0.94, s.ty));

        // Smooth interpolation
        s.px += (s.tx - s.px) * Math.min(1, dt * 15);
        s.py += (s.ty - s.py) * Math.min(1, dt * 15);

        const px = s.px * w;
        const py = s.py * h;

        s.trail.push({ x: px, y: py });
        if (s.trail.length > 20) s.trail.shift();

        // Spawn hazards
        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          s.spawnTimer = Math.max(0.18, 0.78 / difficultyFactor);
          const fromTop = Math.random() < 0.72;
          const r = 10 + Math.random() * 14;
          const hx = fromTop ? Math.random() * w : Math.random() < 0.5 ? -r : w + r;
          const hy = fromTop ? -r : Math.random() * (h * 0.65);
          const aimX = px + (Math.random() - 0.5) * 200;
          const aimY = py + (Math.random() - 0.5) * 140;
          const ang = Math.atan2(aimY - hy, aimX - hx);
          const spd = (115 + Math.random() * 90) * difficultyFactor;
          s.hazards.push({
            x: hx,
            y: hy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            r,
            angle: 0,
            spin: (Math.random() - 0.5) * 6,
            grazed: false,
          });
        }

        // Spawn collectible Energy Nodes
        s.nodeTimer -= dt;
        if (s.nodeTimer <= 0 && s.nodes.length < 3) {
          s.nodeTimer = 2.1;
          s.nodes.push({
            x: 40 + Math.random() * (w - 80),
            y: 40 + Math.random() * (h - 80),
            r: 9,
            pulse: 0,
          });
        }

        // Recharge EMP slowly
        s.shield = Math.min(100, s.shield + dt * 7);

        // Passive survival score
        s.score += dt * 18 * s.mult;

        // EMP shockwave render
        if (s.empWave > 0) {
          s.empWave -= dt * 2.2;
          const radius = (1 - Math.max(0, s.empWave)) * 240;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(163, 230, 53, ${Math.max(0, s.empWave)})`;
          ctx.lineWidth = 4;
          ctx.stroke();
        }

        // Update & draw energy nodes
        s.nodes = s.nodes.filter((nd) => {
          nd.pulse += dt * 5;
          const glow = 1 + Math.sin(nd.pulse) * 0.2;
          ctx.save();
          ctx.translate(nd.x, nd.y);
          ctx.rotate(nd.pulse * 0.5);
          ctx.fillStyle = '#a3e635';
          ctx.shadowColor = '#a3e635';
          ctx.shadowBlur = 16;
          ctx.fillRect(-nd.r * 0.7 * glow, -nd.r * 0.7 * glow, nd.r * 1.4 * glow, nd.r * 1.4 * glow);
          ctx.restore();

          if (Math.hypot(nd.x - px, nd.y - py) < nd.r + 14) {
            s.mult = Math.min(8, s.mult + 1);
            s.score += 80 * s.mult;
            s.shield = Math.min(100, s.shield + 22);
            for (let i = 0; i < 12; i++) {
              const ang = (Math.PI * 2 * i) / 12;
              s.particles.push({
                x: nd.x,
                y: nd.y,
                vx: Math.cos(ang) * 120,
                vy: Math.sin(ang) * 120,
                life: 0.9,
                color: '#bef264',
                size: 2.8,
              });
            }
            return false;
          }
          return true;
        });

        // Update & draw hazards
        let crashed = false;
        s.hazards = s.hazards.filter((hz) => {
          hz.x += hz.vx * dt;
          hz.y += hz.vy * dt;
          hz.angle += hz.spin * dt;

          const dist = Math.hypot(hz.x - px, hz.y - py);
          if (!hz.grazed && dist < hz.r + 30 && dist >= hz.r + 7) {
            hz.grazed = true;
            s.score += 25 * s.mult;
            s.shield = Math.min(100, s.shield + 8);
          }
          if (dist < hz.r + 7) {
            crashed = true;
          }

          ctx.save();
          ctx.translate(hz.x, hz.y);
          ctx.rotate(hz.angle);
          ctx.fillStyle = hz.grazed ? '#f59e0b' : '#ef4444';
          ctx.strokeStyle = '#fecaca';
          ctx.lineWidth = 1.5;
          ctx.shadowColor = hz.grazed ? '#f59e0b' : '#ef4444';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI * 2 * i) / 6;
            const x = Math.cos(a) * hz.r;
            const y = Math.sin(a) * hz.r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          return hz.x > -60 && hz.x < w + 60 && hz.y > -60 && hz.y < h + 60;
        });

        // Draw trail
        if (s.trail.length > 1) {
          for (let i = 1; i < s.trail.length; i++) {
            const alpha = i / s.trail.length;
            ctx.strokeStyle = `rgba(163, 230, 53, ${alpha * 0.55})`;
            ctx.lineWidth = alpha * 6;
            ctx.beginPath();
            ctx.moveTo(s.trail[i - 1].x, s.trail[i - 1].y);
            ctx.lineTo(s.trail[i].x, s.trail[i].y);
            ctx.stroke();
          }
        }

        // Draw player interceptor ship
        ctx.save();
        ctx.translate(px, py);
        ctx.fillStyle = '#a3e635';
        ctx.shadowColor = '#a3e635';
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(10, 10);
        ctx.lineTo(0, 5);
        ctx.lineTo(-10, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Update particles
        s.particles = s.particles.filter((pt) => {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt * 2.2;
          if (pt.life <= 0) return false;
          ctx.globalAlpha = Math.max(0, pt.life);
          ctx.fillStyle = pt.color;
          ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
          ctx.globalAlpha = 1;
          return true;
        });

        if (crashed) {
          s.running = false;
          const finalScore = Math.floor(s.score);
          setScore(finalScore);
          setPhase('over');
          if (finalScore > best) {
            setBest(finalScore);
            try {
              localStorage.setItem('tc_neural_drift_best', String(finalScore));
            } catch {
              // ignore
            }
          }
          onComplete('loss', finalScore);
        }

        uiTick += dt;
        if (uiTick > 0.1) {
          uiTick = 0;
          setScore(Math.floor(s.score));
          setMultiplier(s.mult);
          setShieldPct(Math.floor(s.shield));
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [best, onComplete]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.running || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    stateRef.current.tx = (e.clientX - rect.left) / rect.width;
    stateRef.current.ty = (e.clientY - rect.top) / rect.height;
  };

  return (
    <div className="max-w-2xl mx-auto space-y-3">
      <div className="grid grid-cols-3 gap-2.5 text-center">
        <div className="tc-card p-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">Score</div>
          <div className="font-mono text-lg font-extrabold text-[var(--tc-accent)]">{score.toLocaleString()}</div>
        </div>
        <div className="tc-card p-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">Multiplier</div>
          <div className="font-mono text-lg font-extrabold text-white">×{multiplier}</div>
        </div>
        <div className="tc-card p-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)]">Personal Best</div>
          <div className="font-mono text-lg font-extrabold text-white">{best.toLocaleString()}</div>
        </div>
      </div>

      <div className="relative rounded-3xl overflow-hidden border border-[var(--tc-border)] shadow-2xl bg-[#050804]">
        <canvas
          ref={canvasRef}
          width={640}
          height={420}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerMove}
          className="w-full h-auto block cursor-crosshair touch-none"
        />

        {phase !== 'playing' && (
          <div className="absolute inset-0 bg-black/70 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center space-y-3">
            <Zap className="w-10 h-10 text-[var(--tc-accent)]" />
            <h3 className="font-display text-2xl font-extrabold text-white">
              {phase === 'ready' ? 'Neural Drift' : `Signal Lost — ${score.toLocaleString()}`}
            </h3>
            <p className="text-xs text-[var(--tc-muted)] max-w-sm">
              Steer with mouse, touch, or WASD/Arrows. Graze red hexagons for bonus energy, collect lime cores for multiplier stacks, and press Space when EMP reaches 100%.
            </p>
            <button
              type="button"
              onClick={startGame}
              className="tc-btn-primary px-6 py-2.5 text-xs font-extrabold flex items-center gap-2"
            >
              {phase === 'ready' ? <Play className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
              {phase === 'ready' ? 'Launch Arena' : 'Play Again'}
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 tc-card px-4 py-2.5">
        <div className="flex-1 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="inline-flex items-center gap-1.5 text-[var(--tc-accent)]">
              <Shield className="w-3.5 h-3.5" /> EMP Pulse Charge
            </span>
            <span className="font-mono">{shieldPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${
                shieldPct >= 100 ? 'bg-[var(--tc-accent)] shadow-[0_0_12px_#a3e635]' : 'bg-[#65a30d]'
              }`}
              style={{ width: `${shieldPct}%` }}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={triggerEmp}
          disabled={phase !== 'playing' || shieldPct < 100}
          className="tc-btn-primary px-4 py-2 text-xs font-extrabold disabled:opacity-40"
        >
          Trigger EMP
        </button>
      </div>
    </div>
  );
};
