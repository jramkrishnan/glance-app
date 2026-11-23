// Confetti burst from a point (the buddy's head), drawn on a canvas. Main hides the window when it is done.
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const COLORS = ['#ff5a7a', '#ffc94a', '#4f8ff7', '#5ee0a0', '#b98cff', '#ff9a4a'];
let parts = [], raf = 0;
function fit() { const k = devicePixelRatio || 1; cv.width = innerWidth * k; cv.height = innerHeight * k; ctx.setTransform(k, 0, 0, k, 0, 0); }
function burst(x, y) {
  fit();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, n = reduce ? 24 : 90;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5, v = 4 + Math.random() * 6;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 4 + Math.random() * 5, h: 6 + Math.random() * 6,
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: COLORS[i % COLORS.length], life: 0 });
  }
  if (!raf) raf = requestAnimationFrame(step);
}
function step() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter(p => p.life < 110 && p.y < innerHeight + 20);
  for (const p of parts) {
    p.life++; p.vy += 0.18; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
    ctx.save(); ctx.globalAlpha = Math.max(0, 1 - p.life / 110); ctx.translate(p.x, p.y); ctx.rotate(p.r);
    ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life / 6))); ctx.restore();
  }
  raf = parts.length ? requestAnimationFrame(step) : 0;
}
window.glance.onConfetti(({ x, y }) => burst(x, y));
