// Canvas 2D particle / effect engine for the World Cup live banner + stadium.
// Ported from the reference `animation (1)/particles.jsx` (FIFA-26 demo) to TS.
// One MatchParticleField is created per canvas instance; it owns its own rAF loop.
//
// Continuous modes (attack / aggressive / possession) are driven by live momentum;
// one-shot bursts (goal / foul / block) fire on match events. When `reduced` is set
// (prefers-reduced-motion) all emission + flashes are suppressed so the canvas stays
// inert while the surrounding layout renders normally.

const TAU = Math.PI * 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(arr: T[]): T => arr[(Math.random() * arr.length) | 0];

// FIFA-26-vibe spectrum used for goal confetti.
const SPECTRUM = [
  "#ff3b6b",
  "#ff7a3d",
  "#ffd23d",
  "#3ee08f",
  "#36d6e7",
  "#5b8cff",
  "#b46bff",
];

export type FieldMode = "flow" | "attack" | "aggressive" | "possession";
export type AttackSide = "A" | "B";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  max: number;
  size: number;
  color: string;
  shape: "rect" | "dot";
  spin: number;
  rot: number;
  soft?: boolean;
};

type Ring = {
  x: number;
  y: number;
  r: number;
  vr: number;
  life: number;
  max: number;
  color: string; // "r,g,b"
  w: number;
};

type Streak = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  w: number;
  color: string;
};

export class MatchParticleField {
  private canvas: HTMLCanvasElement;
  private W: number;
  private H: number;
  private dpr: number;
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private streaks: Streak[] = [];
  private flash = 0;
  private flashColor = "255,255,255";
  private mode: FieldMode = "flow";
  private attackSide: AttackSide = "A";
  private last: number;
  private acc = 0;
  private running = true;
  private reduced: boolean;
  private teamColors: { A: string; B: string } = { A: "#ff3b6b", B: "#4d7bff" };
  private raf = 0;

  constructor(
    canvas: HTMLCanvasElement,
    W: number,
    H: number,
    reduced = false,
  ) {
    this.canvas = canvas;
    this.W = W;
    this.H = H;
    this.reduced = reduced;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(W * this.dpr));
    canvas.height = Math.max(1, Math.round(H * this.dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context unavailable");
    this.ctx = ctx;
    this.ctx.scale(this.dpr, this.dpr);
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Resize the backing store after a layout change (keeps DPR crisp). */
  resize(W: number, H: number): void {
    this.W = W;
    this.H = H;
    this.canvas.width = Math.max(1, Math.round(W * this.dpr));
    this.canvas.height = Math.max(1, Math.round(H * this.dpr));
    this.ctx.scale(this.dpr, this.dpr);
  }

  setColors(a: string, b: string): void {
    this.teamColors = { A: a, B: b };
  }

  setMode(mode: FieldMode, side?: AttackSide): void {
    this.mode = mode;
    if (side) this.attackSide = side;
  }

  // ----- one-shot bursts -------------------------------------------------
  goal(): void {
    if (this.reduced) return;
    this.flash = 0.9;
    this.flashColor = "255,255,255";
    const cx = this.W / 2;
    const cy = this.H / 2;
    for (let i = 0; i < 140; i++) {
      const a = rand(0, TAU);
      const sp = rand(60, 460);
      this.particles.push({
        x: cx + rand(-30, 30),
        y: cy + rand(-8, 8),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rand(40, 160),
        g: 520,
        life: 0,
        max: rand(0.7, 1.5),
        size: rand(2.5, 6),
        color: pick(SPECTRUM),
        shape: Math.random() < 0.6 ? "rect" : "dot",
        spin: rand(-12, 12),
        rot: rand(0, TAU),
      });
    }
    this.rings.push({
      x: cx,
      y: cy,
      r: 4,
      vr: 540,
      life: 0,
      max: 0.7,
      color: "255,255,255",
      w: 5,
    });
    this.rings.push({
      x: cx,
      y: cy,
      r: 4,
      vr: 360,
      life: 0,
      max: 0.9,
      color: "255,210,80",
      w: 3,
    });
  }

  foul(): void {
    if (this.reduced) return;
    this.flash = 0.55;
    this.flashColor = "255,210,40";
    const cx = this.W / 2;
    const cy = this.H / 2;
    for (let i = 0; i < 3; i++) {
      this.rings.push({
        x: cx,
        y: cy,
        r: 4,
        vr: 220 + i * 60,
        life: -i * 0.12,
        max: 0.8,
        color: "255,221,61",
        w: 2.5,
      });
    }
  }

  block(): void {
    if (this.reduced) return;
    const defX = this.attackSide === "A" ? this.W - 30 : 30;
    const cy = this.H / 2;
    for (let i = 0; i < 2; i++) {
      this.rings.push({
        x: defX,
        y: cy,
        r: 4,
        vr: 200 + i * 70,
        life: -i * 0.1,
        max: 0.6,
        color: "120,170,255",
        w: 3,
      });
    }
    for (let i = 0; i < 26; i++) {
      const back = this.attackSide === "A" ? -1 : 1;
      this.particles.push({
        x: defX,
        y: cy + rand(-22, 22),
        vx: back * rand(80, 280),
        vy: rand(-160, 160),
        g: 280,
        life: 0,
        max: rand(0.4, 0.8),
        size: rand(1.5, 3),
        color: "#9ec2ff",
        shape: "dot",
        spin: 0,
        rot: 0,
      });
    }
    this.flash = 0.2;
    this.flashColor = "120,160,255";
  }

  /** Red card — distinct from the yellow `foul()`: red flash, red rings, and a
   *  couple of tumbling red "card" rects. */
  redCard(): void {
    if (this.reduced) return;
    this.flash = 0.6;
    this.flashColor = "255,46,70";
    const cx = this.W / 2;
    const cy = this.H / 2;
    for (let i = 0; i < 3; i++) {
      this.rings.push({
        x: cx,
        y: cy,
        r: 4,
        vr: 240 + i * 70,
        life: -i * 0.12,
        max: 0.85,
        color: "255,46,70",
        w: 3,
      });
    }
    for (let i = 0; i < 5; i++) {
      this.particles.push({
        x: cx + rand(-26, 26),
        y: cy - rand(10, 40),
        vx: rand(-70, 70),
        vy: rand(-40, 40),
        g: 360,
        life: 0,
        max: rand(0.8, 1.4),
        size: rand(5, 8),
        color: "#e5113a",
        shape: "rect",
        spin: rand(-8, 8),
        rot: rand(0, TAU),
      });
    }
  }

  /** Corner kick — low-intensity flare at the attacking-side corner flag, with a
   *  few streaks swung in toward the goalmouth. */
  corner(side: AttackSide): void {
    if (this.reduced) return;
    // Attacking side A → attacks right (corner near right edge); B mirrors.
    const cornerX = side === "A" ? this.W - 18 : 18;
    const cornerY = Math.random() < 0.5 ? 18 : this.H - 18;
    const col = this.teamColors[side];
    this.rings.push({
      x: cornerX,
      y: cornerY,
      r: 3,
      vr: 200,
      life: 0,
      max: 0.7,
      color: "255,255,255",
      w: 2,
    });
    const toGoal = side === "A" ? -1 : 1;
    for (let i = 0; i < 8; i++) {
      this.streaks.push({
        x: cornerX,
        y: cornerY,
        vx: toGoal * rand(160, 300),
        vy: (this.H / 2 - cornerY > 0 ? 1 : -1) * rand(60, 160),
        life: 0,
        max: rand(0.4, 0.7),
        w: rand(1, 2),
        color: col,
      });
    }
  }

  /** Substitution — calm green/grey embers drifting up, faint flash. */
  sub(): void {
    if (this.reduced) return;
    this.flash = 0.12;
    this.flashColor = "120,200,140";
    const cx = this.W / 2;
    for (let i = 0; i < 12; i++) {
      this.particles.push({
        x: cx + rand(-40, 40),
        y: this.H / 2 + rand(-16, 16),
        vx: rand(-12, 12),
        vy: rand(-26, -54),
        g: -6,
        life: 0,
        max: rand(1.2, 2.0),
        size: rand(1.6, 3),
        color: Math.random() < 0.5 ? "#3ee08f" : "#b7c0cc",
        shape: "dot",
        spin: 0,
        rot: 0,
        soft: true,
      });
    }
  }

  /** Penalty awarded — tense slow rings at the attacking-side penalty spot. */
  penalty(side: AttackSide): void {
    if (this.reduced) return;
    this.flash = 0.2;
    this.flashColor = "255,210,80";
    const spotX = side === "A" ? this.W * 0.82 : this.W * 0.18;
    const cy = this.H / 2;
    for (let i = 0; i < 2; i++) {
      this.rings.push({
        x: spotX,
        y: cy,
        r: 4,
        vr: 120 + i * 50,
        life: -i * 0.18,
        max: 1.1,
        color: "255,221,61",
        w: 2.5,
      });
    }
  }

  /** VAR review — neutral slow ring + dim cool flash (the "checking" beat). */
  varReview(): void {
    if (this.reduced) return;
    this.flash = 0.15;
    this.flashColor = "150,180,255";
    const cx = this.W / 2;
    const cy = this.H / 2;
    this.rings.push({
      x: cx,
      y: cy,
      r: 4,
      vr: 150,
      life: 0,
      max: 1.2,
      color: "180,200,255",
      w: 2,
    });
  }

  // ----- continuous emission ---------------------------------------------
  private emit(dt: number): void {
    if (this.reduced) {
      this.acc = 0;
      return;
    }
    const m = this.mode;
    if (m === "attack" || m === "aggressive") {
      const intense = m === "aggressive";
      const rate = intense ? 90 : 42; // streaks per second
      this.acc += dt * rate;
      const dir = this.attackSide === "A" ? 1 : -1;
      const startX = dir === 1 ? -20 : this.W + 20;
      const col = this.teamColors[this.attackSide];
      while (this.acc > 1) {
        this.acc -= 1;
        const sp = dir * rand(intense ? 360 : 240, intense ? 720 : 460);
        this.streaks.push({
          x: startX + rand(0, 60) * dir,
          y: rand(8, this.H - 8),
          vx: sp,
          vy: rand(-18, 18),
          life: 0,
          max: rand(0.5, 1.0),
          w: intense ? rand(2, 4) : rand(1, 2.4),
          color: intense ? (Math.random() < 0.4 ? "#ff2e63" : col) : col,
        });
      }
    } else if (m === "possession") {
      // calm drifting embers in the team color, low rate
      this.acc += dt * 14;
      while (this.acc > 1) {
        this.acc -= 1;
        this.particles.push({
          x: rand(0, this.W),
          y: this.H + 4,
          vx: rand(-10, 10),
          vy: rand(-22, -46),
          g: -6,
          life: 0,
          max: rand(1.4, 2.4),
          size: rand(1.2, 2.6),
          color: this.teamColors[this.attackSide],
          shape: "dot",
          spin: 0,
          rot: 0,
          soft: true,
        });
      }
    } else {
      this.acc = 0;
    }
  }

  private loop(now: number): void {
    if (!this.running) return;
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.05) dt = 0.05;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.W, this.H);

    this.emit(dt);

    // streaks (attack energy) — drawn with additive glow
    ctx.globalCompositeOperation = "lighter";
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.life += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const t = s.life / s.max;
      if (t >= 1) {
        this.streaks.splice(i, 1);
        continue;
      }
      const a = Math.sin(t * Math.PI) * 0.85;
      const tailX = s.x - s.vx * 0.05;
      const grad = ctx.createLinearGradient(tailX, s.y, s.x, s.y);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, this.hexToRgba(s.color, a));
      ctx.strokeStyle = grad;
      ctx.lineWidth = s.w;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tailX, s.y - s.vy * 0.05);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }

    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      const t = p.life / p.max;
      if (t >= 1) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += (p.spin || 0) * dt;
      const a = p.soft ? Math.sin(t * Math.PI) * 0.6 : 1 - t;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === "rect") {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size, p.size, p.size * 2);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life < 0) continue;
      r.r += r.vr * dt;
      const t = r.life / r.max;
      if (t >= 1) {
        this.rings.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.strokeStyle = `rgba(${r.color},1)`;
      ctx.lineWidth = r.w * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // full-frame flash
    if (this.flash > 0.001) {
      ctx.fillStyle = `rgba(${this.flashColor},${this.flash})`;
      ctx.fillRect(0, 0, this.W, this.H);
      this.flash -= dt * 2.6;
      if (this.flash < 0) this.flash = 0;
    }

    this.raf = requestAnimationFrame(this.loop);
  }

  private hexToRgba(hex: string, a: number): string {
    const h = hex.replace("#", "");
    const n = Number.parseInt(
      h.length === 3
        ? h
            .split("")
            .map((c) => c + c)
            .join("")
        : h,
      16,
    );
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}
