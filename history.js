// Chat history, stored only on this Mac in the app's data folder (~/Library/Application Support/Glance/history).
// Each chat is up to three files: <id>.json (title, questions, answers, a small thumbnail), <id>.jpg (the snip, shrunk)
// and <id>.files.json (pasted or attached files, kept apart so the history list stays quick to read).
const { app, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const KEEP = 200; // oldest chats beyond this are removed
const dir = () => path.join(app.getPath('userData'), 'history');
const safeId = id => { const s = String(id || ''); if (!/^[\w.-]{1,80}$/.test(s)) throw new Error('bad chat id'); return s; };
const file = (id, ext) => path.join(dir(), safeId(id) + ext);

function shrink(dataUrl, maxW, quality) {
  let img = nativeImage.createFromDataURL(dataUrl);
  if (img.isEmpty()) return null;
  if (img.getSize().width > maxW) img = img.resize({ width: maxW, quality: 'good' });
  return img.toJPEG(quality);
}

function save(chat) {
  fs.mkdirSync(dir(), { recursive: true });
  const id = safeId(chat.id), json = file(id, '.json');
  let thumb = '';
  try { thumb = JSON.parse(fs.readFileSync(json, 'utf8')).thumb || ''; } catch (e) {}
  if (!fs.existsSync(file(id, '.jpg')) && chat.image) {
    const big = shrink(chat.image, 1600, 82); if (big) fs.writeFileSync(file(id, '.jpg'), big);
    const small = shrink(chat.image, 160, 70); if (small) thumb = 'data:image/jpeg;base64,' + small.toString('base64');
  }
  const rec = { id, created: chat.created, updated: Date.now(), title: String(chat.title || 'Snip').slice(0, 140), thumb,
    msgs: (chat.msgs || []).map(m => ({ role: m.role, text: m.text })), turns: chat.turns || [],
    noteId: String(chat.noteId || '').slice(0, 300), notedTurns: Number(chat.notedTurns) || 0 }; // the Apple Notes note this chat saves into
  const files = (chat.msgs || []).map(m => m.files || null);
  if (files.some(Boolean)) { const fj = file(id, '.files.json'); fs.writeFileSync(fj + '.tmp', JSON.stringify(files)); fs.renameSync(fj + '.tmp', fj); }
  fs.writeFileSync(json + '.tmp', JSON.stringify(rec)); fs.renameSync(json + '.tmp', json);
  prune();
  return true;
}

function all() {
  let names = [];
  try { names = fs.readdirSync(dir()).filter(n => n.endsWith('.json') && !n.endsWith('.files.json')); } catch (e) { return []; }
  const out = [];
  for (const n of names) { try { out.push(JSON.parse(fs.readFileSync(path.join(dir(), n), 'utf8'))); } catch (e) {} }
  return out.sort((a, b) => b.updated - a.updated);
}

const list = () => all().map(c => ({ id: c.id, created: c.created, updated: c.updated, title: c.title, thumb: c.thumb, count: (c.turns || []).length }));

function load(id) {
  const rec = JSON.parse(fs.readFileSync(file(id, '.json'), 'utf8'));
  try { rec.image = 'data:image/jpeg;base64,' + fs.readFileSync(file(id, '.jpg')).toString('base64'); } catch (e) { rec.image = rec.thumb || null; }
  try { JSON.parse(fs.readFileSync(file(id, '.files.json'), 'utf8')).forEach((f, i) => { if (f && rec.msgs[i]) rec.msgs[i].files = f; }); } catch (e) {}
  return rec;
}

function remove(id) { for (const ext of ['.json', '.jpg', '.files.json']) { try { fs.unlinkSync(file(id, ext)); } catch (e) {} } return true; }
function clear() { try { fs.rmSync(dir(), { recursive: true, force: true }); } catch (e) {} return true; }
function prune() { all().slice(KEEP).forEach(c => remove(c.id)); }

module.exports = { save, list, load, remove, clear };
