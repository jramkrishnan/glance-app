// Click to snip, drag to move, right-click for the menu.
const buddy = document.getElementById('buddy');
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
buddy.addEventListener('pointerup', e => {
  if (!down) return;
  window.glance.drag({ phase: 'end' });
  const click = !moved; down = null;
  if (click) window.glance.snip();
});
buddy.addEventListener('contextmenu', e => { e.preventDefault(); window.glance.menu(); });
window.glance.onMood(m => { document.body.className = m; });
