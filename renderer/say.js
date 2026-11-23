// Shows what Penn is saying. kind: listening | hearing | thinking | happy | sad.
window.glance.onSay(({ text, kind }) => {
  if (!text) { document.body.className = ''; return; }
  document.getElementById('text').textContent = text;
  document.body.className = 'on ' + (kind || '');
});
