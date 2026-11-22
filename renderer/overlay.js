// Freeze-frame selection: the screenshot fills the window exactly, so crop math is a simple scale.
const img = document.getElementById('shot'), box = document.getElementById('box'), dim = document.getElementById('dim');
let start = null, ready = false;
window.glance.onShot(shot => { img.onload = () => { ready = true; }; img.src = shot; });
function crop(x, y, w, h) {
  const sx = img.naturalWidth / window.innerWidth, sy = img.naturalHeight / window.innerHeight;
  const cx = Math.max(0, x * sx), cy = Math.max(0, y * sy);
  const cw = Math.min(img.naturalWidth - cx, w * sx), ch = Math.min(img.naturalHeight - cy, h * sy);
  const k = Math.min(1, 1600 / Math.max(cw, ch)); // keep uploads small
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(cw * k)); c.height = Math.max(1, Math.round(ch * k));
  c.getContext('2d').drawImage(img, cx, cy, cw, ch, 0, 0, c.width, c.height);
  window.glance.crop(c.toDataURL('image/png'));
}
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') window.glance.cancel();
  if (e.key === 'Enter' && ready) crop(0, 0, window.innerWidth, window.innerHeight);
});
window.addEventListener('mousedown', e => { if (!ready) return; start = { x: e.clientX, y: e.clientY }; box.style.display = 'block'; dim.style.display = 'none'; draw(e); });
window.addEventListener('mousemove', e => { if (start) draw(e); });
window.addEventListener('mouseup', e => {
  if (!start) return;
  const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY), w = Math.abs(e.clientX - start.x), h = Math.abs(e.clientY - start.y);
  start = null;
  if (w < 8 || h < 8) { box.style.display = 'none'; dim.style.display = 'block'; return; }
  crop(x, y, w, h);
});
function draw(e) {
  const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
  Object.assign(box.style, { left: x + 'px', top: y + 'px', width: Math.abs(e.clientX - start.x) + 'px', height: Math.abs(e.clientY - start.y) + 'px' });
}
