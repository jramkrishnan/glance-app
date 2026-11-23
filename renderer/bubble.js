// Click to snip (or to hide the panel when it is open), drag to move, right-click for the menu (show panel, settings). Option+Shift+S also snips.
const buddy = document.getElementById('buddy');
const pupils = document.getElementById('pupils');
let down = null, moved = false;
buddy.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  buddy.setPointerCapture(e.pointerId);
  down = { x: e.screenX, y: e.screenY }; moved = false;
  window.glance.drag({ phase: 'start', sx: e.screenX, sy: e.screenY });
});
buddy.addEventListener('pointermove', e => {
  if (!down) return;
  if (Math.abs(e.screenX - down.x) + Math.abs(e.screenY - down.y) > 4) moved = true;
  if (moved) window.glance.drag({ phase: 'move', sx: e.screenX, sy: e.screenY });
});
buddy.addEventListener('pointerup', () => {
  if (!down) return;
  window.glance.drag({ phase: 'end' });
  const click = !moved; down = null;
  if (click) window.glance.buddy();
});
buddy.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.glance.buddy(); } });
buddy.addEventListener('contextmenu', e => { e.preventDefault(); window.glance.menu(); });

// Eyes: follow the pointer while idle, look up while thinking, look straight at you while listening.
let mood = 'idle';
const lookAt = (x, y) => { pupils.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`; };
window.glance.onLook(({ dx, dy }) => {
  if (mood !== 'idle' || sleeping) return;
  const d = Math.hypot(dx, dy) || 1, reach = Math.min(1, d / 220);
  lookAt(dx / d * 3.2 * reach, dy / d * 3.6 * reach);
});
window.glance.onMood(m => {
  mood = m; wake(); paint();
  if (m === 'thinking') lookAt(2.6, -3.4); else if (m === 'listening') lookAt(0, 0.5); else if (m === 'happy') lookAt(0, -1.5); else if (m === 'sad') lookAt(-0.5, 3.2);
});

// ---------- left alone: wave every 20 s, fall asleep after 5 minutes; any touch or use of Glance wakes him ----------
const WAVE_EVERY = 20000, SLEEP_AFTER = 5 * 60000;
let lastActive = Date.now(), lastWave = Date.now(), sleeping = false, extra = '';
const paint = () => { document.body.className = mood + (sleeping ? ' sleeping' : extra ? ' ' + extra : ''); };
function flash(cls, ms) { extra = cls; paint(); clearTimeout(flash.t); flash.t = setTimeout(() => { extra = ''; paint(); }, ms); }
function wake() {
  lastActive = lastWave = Date.now();
  if (!sleeping) return;
  sleeping = false; flash('waking', 700);
}
['pointerenter', 'pointerdown', 'pointermove', 'keydown', 'focus'].forEach(ev => buddy.addEventListener(ev, wake));
window.glance.onActivity && window.glance.onActivity(wake); // the panel is in use
setInterval(() => {
  const now = Date.now();
  if (mood !== 'idle' || sleeping || buddy.matches(':hover')) return;
  if (now - lastActive >= SLEEP_AFTER) { sleeping = true; extra = ''; lookAt(0, 0); paint(); return; }
  if (now - lastActive >= WAVE_EVERY && now - lastWave >= WAVE_EVERY) { lastWave = now; flash('waving', 1900); }
}, 1000);
