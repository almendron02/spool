import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/dm-sans';
import '@fontsource/special-elite/400.css';
import './style.css';
import { mountTypewriter } from './typewriter.js';

const app = document.querySelector('#app');
const storageKey = 'spool.v1';
const defaultState = { drafts: [], sound: true };
let state = { ...defaultState };
try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  if (Array.isArray(stored?.drafts)) state = { ...defaultState, ...stored };
} catch {
  // A fresh page remains available when storage is blocked.
}

const logo = '<a class="wordmark" href="#home" aria-label="Spool home"><img src="/spool.svg" width="15" height="15" alt="">Spool</a>';
const label = (draft) => draft.title.trim() || 'Untitled page';
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
let detachWriter;

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function home() {
  app.innerHTML = `<main class="home" aria-labelledby="hero-title">
    ${logo}
    <h1 id="hero-title">For the love of typing one<br>keystroke at a time.</h1>
    <p>A nod to slower days, clearer thoughts, and the joy of putting<br class="wide-break"> words on paper. No distractions, just you and the keys.</p>
    <a class="button button-primary" href="#library">Open library <span aria-hidden="true">↗</span></a>
    <img class="hero-image" src="/images/typewriter-front.jpg" width="1024" height="1024" fetchpriority="high" alt="Front view of a black manual typewriter with a blank sheet of paper">
  </main>`;
  const hero = app.querySelector('.home');
  const photo = hero.querySelector('.hero-image');
  const reset = () => {
    photo.style.removeProperty('--pointer-x');
    photo.style.removeProperty('--pointer-y');
  };
  hero.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const bounds = hero.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    photo.style.setProperty('--pointer-x', `${x * 12}px`);
    photo.style.setProperty('--pointer-y', `${y * 8}px`);
  });
  hero.addEventListener('pointerleave', reset);
  hero.addEventListener('pointercancel', reset);
}

function write(id) {
  let draft = state.drafts.find((entry) => entry.id === id);
  if (id && id !== 'new' && !draft) {
    history.replaceState(null, '', '#library');
    library();
    return 'library';
  }
  app.innerHTML = '<main class="writing-room" id="typewriter"></main>';
  detachWriter = mountTypewriter(document.querySelector('#typewriter'), {
    draft,
    settings: state,
    onSettingsChange: save,
    onEdit({ title, body, paper }) {
      if (!draft && !title.trim() && !body.trim()) return true;
      if (!draft) {
        draft = { id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('') };
        state.drafts.push(draft);
        history.replaceState(null, '', `#write/${draft.id}`);
      }
      Object.assign(draft, { title, body, paper, updated: Date.now() });
      return save();
    },
  });
  return 'write';
}

function library() {
  app.innerHTML = `<header class="library-header">${logo}</header>
    <main class="library wrap">
      <div class="library-heading">
        <div><h1>Library</h1><p>Pages saved in this browser.</p></div>
        <a class="button button-primary" href="#write/new">New page <span aria-hidden="true">+</span></a>
      </div>
      <p class="library-empty" hidden>Your first page is waiting to be written.</p>
      <ul class="draft-list" aria-label="Saved pages"></ul>
      <dialog class="delete-dialog" aria-labelledby="delete-title">
        <form method="dialog">
          <h2 id="delete-title">Delete this page?</h2>
          <p>This permanently removes the draft from this browser.</p>
          <div class="dialog-actions">
            <button class="button button-outline" value="cancel" autofocus>Cancel</button>
            <button class="button button-primary" value="delete">Delete</button>
          </div>
        </form>
      </dialog>
    </main>`;

  const list = app.querySelector('.draft-list');
  const dialog = app.querySelector('dialog');
  let pendingDelete;
  const drafts = [...state.drafts].sort((first, second) => second.updated - first.updated);
  app.querySelector('.library-empty').hidden = drafts.length > 0;
  for (const draft of drafts) {
    const row = document.createElement('li');
    row.innerHTML = '<a><span class="draft-name"></span><span class="draft-preview"></span></a><time></time><button type="button" class="text-button">Delete</button>';
    row.querySelector('a').href = `#write/${draft.id}`;
    row.querySelector('.draft-name').textContent = label(draft);
    row.querySelector('.draft-preview').textContent = draft.body.trim().replace(/\s+/g, ' ') || 'Blank page';
    const time = row.querySelector('time');
    time.dateTime = new Date(draft.updated).toISOString();
    time.textContent = dateFormat.format(draft.updated);
    const removeButton = row.querySelector('button');
    removeButton.setAttribute('aria-label', `Delete ${label(draft)}`);
    removeButton.addEventListener('click', () => {
      pendingDelete = draft.id;
      dialog.returnValue = '';
      dialog.showModal();
    });
    list.append(row);
  }
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'delete') return;
    state.drafts = state.drafts.filter(({ id }) => id !== pendingDelete);
    const saved = save();
    library();
    app.querySelector('.library-heading a').focus();
    if (!saved) {
      const notice = document.createElement('p');
      notice.setAttribute('role', 'status');
      notice.textContent = 'Browser storage is unavailable. The deletion may not persist.';
      app.querySelector('.library-heading').after(notice);
    }
  });
}

function render() {
  detachWriter?.();
  detachWriter = undefined;
  let [view, id] = location.hash.slice(1).split('/');
  if (view === 'write') view = write(id);
  else if (view === 'library') library();
  else home();

  document.title = view === 'write' ? 'Writing room — Spool' : view === 'library' ? 'Your library — Spool' : 'Spool — For the love of typing';
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
render();
