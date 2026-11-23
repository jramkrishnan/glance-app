// Save to Apple Notes (main process). Notes are written by AppleScript through osascript.
// No note text is ever placed inside the AppleScript source: the script is a fixed string and the
// body reaches it through a temporary file and the mode/target as separate arguments (on run argv), so no text
// can become code. (A file, not an argument, because a snip image can be bigger than macOS allows for arguments.)
// The note body is HTML built here from plain text, with every piece of text HTML-escaped first.
const { execFile } = require('child_process');
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCRIPT = `
on run argv
  set noteBody to read (POSIX file (item 1 of argv)) as «class utf8»
  set mode to item 2 of argv
  set targetId to item 3 of argv
  tell application "Notes"
    tell default account
      if not (exists folder "Glance") then make new folder with properties {name:"Glance"}
      set glanceFolder to folder "Glance"
    end tell
    if mode is "append" then
      try
        set n to note id targetId
        set body of n to (body of n) & noteBody
        return "appended " & (id of n)
      end try
    end if
    set n to make new note at glanceFolder with properties {body:noteBody}
    return "created " & (id of n)
  end tell
end run`;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// escape first, then allow only **bold** back in
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '$1');
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

// The snip, shrunk to at most 1200 px wide, as a JPEG data URL (Notes turns it into an attachment).
function smallJPEG(dataUrl) {
  try {
    if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(dataUrl)) return '';
    let im = nativeImage.createFromDataURL(dataUrl);
    if (im.isEmpty()) return '';
    if (im.getSize().width > 1200) im = im.resize({ width: 1200, quality: 'good' });
    return 'data:image/jpeg;base64,' + im.toJPEG(80).toString('base64');
  } catch (e) { return ''; }
}

// A short answer in Glance's markdown-lite (paragraphs and "- " bullets) to note HTML.
function answerHTML(text) {
  return clip(text, 20000).trim().split(/\n\s*\n/).map(block => {
    const lines = block.split('\n').filter(l => l.trim());
    if (lines.length && lines.every(l => /^\s*[-•*]\s+/.test(l))) return '<ul>' + lines.map(l => '<li>' + inline(l.replace(/^\s*[-•*]\s+/, '')) + '</li>').join('') + '</ul>';
    return '<div>' + lines.map(inline).join('<br>') + '</div>';
  }).join('<div><br></div>');
}

// note: { title, sections: [{ heading, text } | { heading, bullets: [] }], keyTerms: [], images?: [dataURL] }
function buildHTML(note, opts = {}) {
  const when = new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const parts = [];
  if (opts.append) parts.push('<div><br></div><hr>', `<h2>${inline(clip(note.title, 200)) || 'Added'}</h2>`);
  else parts.push(`<h1>${inline(clip(note.title, 200)) || 'Glance note'}</h1>`);
  parts.push(`<div><i>${esc(when)} · from Glance</i></div><div><br></div>`);
  for (const im of [].concat(note.images || [], note.image || []).slice(0, 6)) {
    const img = smallJPEG(im);
    if (img) parts.push(`<div><img src="${img}"></div><div><br></div>`);
  }
  for (const s of (note.sections || []).slice(0, 40)) {
    if (s.heading) parts.push(`<h3>${inline(clip(s.heading, 300))}</h3>`);
    if (Array.isArray(s.bullets)) parts.push('<ul>' + s.bullets.slice(0, 20).map(b => '<li>' + inline(clip(b, 1000)) + '</li>').join('') + '</ul>');
    else if (s.text) parts.push(answerHTML(s.text));
  }
  const terms = (note.keyTerms || []).map(t => clip(t, 80)).filter(Boolean).slice(0, 12);
  if (terms.length) parts.push('<div><br></div>', `<div><b>Key terms:</b> ${terms.map(esc).join(', ')}</div>`);
  return parts.join('');
}

function friendly(err, stderr) {
  const msg = String(stderr || err.message || '');
  if (/-1743|not authori[sz]ed|not allowed to send/i.test(msg))
    return 'Glance is not allowed to control Notes. Open System Settings > Privacy & Security > Automation, find Glance (or Electron, if you started it from Terminal), and turn on Notes. Then try again.';
  if (/-600|isn.t running|application isn.t running/i.test(msg)) return 'Could not start the Notes app. Open Notes once, then try again.';
  if (err.killed) return 'Notes did not respond in time. If macOS is asking for permission, allow it, then try again.';
  return 'Could not save to Notes: ' + msg.replace(/^.*execution error:\s*/s, '').trim();
}

// mode: "new" | "append" (append falls back to a new note if the target is gone). Resolves { id, appended }.
function save(note, mode = 'new', targetId = '') {
  const body = buildHTML(note, { append: mode === 'append' });
  const tmp = path.join(app.getPath('temp'), 'glance-note-' + crypto.randomBytes(6).toString('hex') + '.html');
  fs.writeFileSync(tmp, body, { mode: 0o600 });
  return new Promise((resolve, reject) => {
    execFile('osascript', ['-e', SCRIPT, tmp, mode === 'append' ? 'append' : 'new', String(targetId || '')], { timeout: 30000, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      fs.rm(tmp, { force: true }, () => {});
      if (err) return reject(new Error(friendly(err, stderr)));
      const out = String(stdout).trim(), m = out.match(/^(created|appended) (.+)$/);
      if (!m) return reject(new Error('Notes gave an unexpected reply: ' + out.slice(0, 200)));
      resolve({ id: m[2], appended: m[1] === 'appended' });
    });
  });
}

module.exports = { save, buildHTML, friendly, SCRIPT };
