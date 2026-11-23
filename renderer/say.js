// Shows what Clippy is saying. kind: listening | hearing | thinking | happy | sad.
// side: above | left | right (where the card sits relative to Clippy; main decides by the room on screen).
let side = 'above';
const paint = (on, kind) => { document.body.className = (on ? 'on ' + (kind || '') + ' ' : '') + 'side-' + side; };
let shown = false, lastKind = '';
window.glance.onSay(msg => {
  if (!msg || !msg.text) { shown = false; paint(false); return; }
  side = msg.side || 'above'; shown = true; lastKind = msg.kind;
  document.getElementById('text').textContent = msg.text;
  paint(true, msg.kind);
});
window.glance.onSaySide(s => { side = s || 'above'; paint(shown, lastKind); });
