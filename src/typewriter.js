import { advanceLine, blankPaper, characters, fromText, margin, nextTab, overrun, readLine, readPaper, rowsPerPage, stamp } from './paper.js';
import { playSound, preloadReturnBell } from './sound.js';

export function mountTypewriter(host, { draft, settings, onSettingsChange, onEdit }) {
  const controller = new AbortController();
  const { signal } = controller;
  const listen = (target, type, action) => target.addEventListener(type, action, { signal });
  const paper = draft?.paper ? structuredClone(draft.paper) : draft?.body ? fromText(draft.body) : blankPaper();
  let released = paper.column > margin;
  let body = draft?.body ?? '';
  let awaitingComposition = false;
  let viewing = false;
  let viewedPage = 0;
  let readerScale = 1;
  let readScrollTarget = -1;
  let exporting = false;

  host.dataset.mode = 'edit';
  host.innerHTML = `
    <header class="room-header">
      <a class="back-link" href="#library"><span aria-hidden="true">←</span> Library</a>
      <input class="draft-title" aria-label="Page title" maxlength="120" placeholder="Untitled page">
      <button class="room-menu-toggle" type="button" aria-label="Document menu" aria-expanded="false" aria-controls="room-tools">
        <span class="menu-icon" aria-hidden="true"></span>
      </button>
      <div class="room-tools" id="room-tools">
        <div class="document-mode" role="group" aria-label="Document mode">
          <button type="button" data-mode="view" aria-pressed="false">View</button>
          <button type="button" data-mode="edit" aria-pressed="true">Edit</button>
        </div>
        <button class="toolbar-button quick-download" data-download type="button"><span>Download PDF</span> <span aria-hidden="true">↓</span></button>
        <details class="controls">
          <summary class="toolbar-button">Controls <span class="chevron" aria-hidden="true"></span></summary>
          <div class="controls-panel">
            <section aria-labelledby="carriage-label">
              <h2 id="carriage-label">Carriage</h2>
              <div class="machine-actions">
                <button type="button" data-action="return">Return <kbd aria-hidden="true">↵</kbd></button>
                <button type="button" data-action="backspace">Backspace <kbd aria-hidden="true">⌫</kbd></button>
                <button type="button" data-action="tab">Tab <kbd aria-hidden="true">⇥</kbd></button>
                <button type="button" data-action="release">Margin release <kbd aria-hidden="true">F2</kbd></button>
                <button type="button" data-action="stop">Set tab stop</button>
                <button type="button" data-action="shift">Shift Lock <span class="control-light" aria-hidden="true"></span></button>
              </div>
            </section>
            <section class="paper-settings" aria-labelledby="settings-label">
              <h2 id="settings-label">Paper &amp; sound</h2>
              <label>Ribbon <select class="ink"><option value="black">Black</option><option value="red">Red</option></select></label>
              <label>Line spacing <select class="spacing"><option value="2">Single</option><option value="3">1.5</option><option value="4">Double</option><option value="6">Triple</option></select></label>
              <label class="sound-control">Typewriter sound <input class="sound" type="checkbox"></label>
            </section>
            <button class="download" data-download type="button"><span>Download PDF</span> <span aria-hidden="true">↓</span></button>
          </div>
        </details>
      </div>
    </header>
    <div class="sheet-window">
      <div class="sheet-track" style="--rows-per-page: ${rowsPerPage}">
        <div class="paper-stack" aria-label="Typed document" role="region"></div>
        <img class="typing-machine" src="/images/typewriter-body.webp" width="1920" height="557" alt="" draggable="false">
        <textarea class="keystroke-input" aria-label="Type on the page" aria-describedby="typing-help" rows="1" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
        <span class="type-position" aria-hidden="true"></span>
      </div>
    </div>
    <p id="typing-help" class="sr-only">Use Enter for a new line, Tab to move to the next stop, and Escape to reach the writing controls. F2 releases the right margin.</p>
    <footer class="room-footer">
      <p class="margin-status" role="status"></p>
      <nav class="page-navigation" aria-label="Document pages" hidden>
        <button type="button" class="previous-page" aria-label="Previous page">‹</button>
        <span class="page-count" aria-live="polite"></span>
        <button type="button" class="next-page" aria-label="Next page">›</button>
      </nav>
    </footer>
    <p class="storage-status" role="status" hidden>Browser storage is unavailable. Download a copy to keep your writing.</p>
    <p class="storage-status export-status" role="status" hidden>Couldn’t create the PDF. Try downloading again.</p>`;

  const header = host.querySelector('.room-header');
  const title = host.querySelector('.draft-title');
  const roomMenu = host.querySelector('.room-menu-toggle');
  const roomTools = host.querySelector('.room-tools');
  const viewport = host.querySelector('.sheet-window');
  const track = host.querySelector('.sheet-track');
  const stack = host.querySelector('.paper-stack');
  const machine = host.querySelector('.typing-machine');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const input = host.querySelector('.keystroke-input');
  const controls = host.querySelector('.controls');
  const controlsButton = controls.querySelector('summary');
  const modeButtons = host.querySelectorAll('.document-mode button');
  const notice = host.querySelector('.margin-status');
  const pageNavigation = host.querySelector('.page-navigation');
  const pageCount = host.querySelector('.page-count');
  const previousPage = host.querySelector('.previous-page');
  const nextPage = host.querySelector('.next-page');
  const saveNotice = host.querySelector('.storage-status');
  const ink = host.querySelector('.ink');
  const spacing = host.querySelector('.spacing');
  const sound = host.querySelector('.sound');
  const downloads = host.querySelectorAll('[data-download]');
  const exportNotice = host.querySelector('.export-status');
  const release = host.querySelector('[data-action="release"]');
  const stop = host.querySelector('[data-action="stop"]');
  const shift = host.querySelector('[data-action="shift"]');
  const rowElements = new Map();
  const sheets = [];
  let jiggle;
  const sentinel = '\u200b';

  title.value = draft?.title ?? '';
  ink.value = paper.ink;
  spacing.value = paper.spacing;
  sound.checked = settings.sound;
  if (settings.sound) preloadReturnBell();

  function play(kind) {
    if (settings.sound) playSound(kind);
  }

  function resetInput() {
    input.value = sentinel;
    input.setSelectionRange(1, 1);
  }

  function sheetFor(index) {
    if (index < sheets.length) return sheets[index];
    while (sheets.length <= index) {
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.style.setProperty('--sheet-index', sheets.length);
      sheet.setAttribute('role', 'group');
      sheet.setAttribute('aria-label', `Page ${sheets.length + 1}`);
      const impressions = document.createElement('div');
      impressions.className = 'impressions';
      sheet.append(impressions);
      stack.append(sheet);
      sheets.push(impressions);
    }
    track.style.setProperty('--sheet-count', sheets.length);
    return sheets[index];
  }

  function drawLine(row) {
    const cells = paper.rows[row];
    if (!cells) return;
    let line = rowElements.get(row);
    if (!line) {
      const impressions = sheetFor(Math.floor(row / rowsPerPage));
      line = document.createElement('div');
      line.className = 'type-line';
      line.dataset.row = row;
      line.style.setProperty('--row', row % rowsPerPage);
      const laterLine = Number(impressions.lastElementChild?.dataset.row) > row
        ? [...impressions.children].find((child) => Number(child.dataset.row) > row)
        : null;
      impressions.insertBefore(line, laterLine ?? null);
      rowElements.set(row, line);
    }
    const readable = document.createElement('span');
    readable.className = 'sr-only';
    readable.textContent = readLine(cells);
    line.replaceChildren(readable);
    cells.forEach((strikes, column) => {
      if (!strikes) return;
      const cell = document.createElement('span');
      cell.className = 'type-cell';
      cell.style.setProperty('--col', column);
      cell.setAttribute('aria-hidden', 'true');
      strikes.forEach(({ glyph, ink: ribbon }, index) => {
        const letter = document.createElement('span');
        const pressure = (glyph.codePointAt(0) + 13 * column + 7 * row + 3 * index) % 11;
        letter.className = ribbon === 'red' ? 'red-ink' : '';
        letter.style.opacity = 0.8 + pressure * 0.018;
        letter.style.translate = `${index % 2 ? 0.45 : 0}px ${(pressure % 3 - 1) * 0.45}px`;
        letter.textContent = glyph;
        cell.append(letter);
      });
      line.append(cell);
    });
  }

  function limit() {
    return margin + (released ? overrun : 0);
  }

  function updatePageNavigation(page) {
    pageNavigation.hidden = sheets.length === 1;
    const pageLabel = `Page ${page + 1} of ${sheets.length}`;
    if (pageCount.textContent !== pageLabel) pageCount.textContent = pageLabel;
    previousPage.disabled = page === 0;
    nextPage.disabled = page === sheets.length - 1;
  }

  function updatePosition() {
    const page = Math.floor(paper.row / rowsPerPage);
    sheetFor(page);
    stack.style.setProperty('--page', page);
    stack.style.setProperty('--row', paper.row % rowsPerPage);
    stack.style.setProperty('--col', paper.column);
    updatePageNavigation(page);
    notice.textContent = paper.column >= limit() ? (released ? 'Right edge · Press Enter' : 'Right margin · Enter or F2') : '';
    release.disabled = released;
    stop.disabled = paper.column === 0 || paper.column >= margin;
    stop.textContent = paper.tabs.includes(paper.column) ? 'Clear tab stop' : 'Set tab stop';
    shift.setAttribute('aria-pressed', String(paper.shiftLock));
  }

  function updateDownloads() {
    for (const button of downloads) {
      button.disabled = !body || exporting;
      button.firstElementChild.textContent = exporting ? 'Making PDF…' : 'Download PDF';
    }
  }

  function commit() {
    saveNotice.hidden = onEdit({ title: title.value, body, paper });
    updateDownloads();
  }

  function syncPage(changedRows) {
    for (const row of changedRows) drawLine(row);
    body = readPaper(paper);
    updatePosition();
    commit();
  }

  function warnAtMargin(previousColumn) {
    if (!released && previousColumn < margin - 5 && paper.column >= margin - 5) play('bell');
  }

  function shakeMachine() {
    if (motion.matches) return;
    jiggle?.cancel();
    jiggle = machine.animate([
      { transform: 'none' },
      { transform: 'translate(.65px, 2px) rotate(.12deg)', offset: .22 },
      { transform: 'translate(-.4px, -.7px) rotate(-.06deg)', offset: .59 },
      { transform: 'none' },
    ], { duration: 145, easing: 'ease-out' });
  }

  function typeText(text, pasted = false) {
    if (viewing) return;
    const changedRows = new Set();
    let struck = false;
    // Finish feeding before a new impression lands at the fixed typing line.
    stack.classList.toggle('feed-paper', text === '\n' && !pasted);
    for (const character of characters(text)) {
      if (character === '\n' || (pasted && paper.column >= limit())) {
        advanceLine(paper);
        released = false;
        changedRows.add(paper.row);
        if (!pasted) play('return');
        if (character === '\n') continue;
      }
      if (paper.column >= limit()) break;
      const previousColumn = paper.column;
      if (character === '\t') {
        paper.column = nextTab(paper, limit());
        if (!pasted) play('tab');
      } else {
        stamp(paper, character);
        struck = true;
        changedRows.add(paper.row);
        if (!pasted) play(character === ' ' ? 'space' : 'strike');
      }
      if (!pasted) warnAtMargin(previousColumn);
    }
    if (struck && !pasted) shakeMachine();
    if (changedRows.size) syncPage(changedRows);
    else updatePosition();
  }

  function moveCarriage(row, column) {
    const nextRow = Math.max(0, Math.min(row, sheets.length * rowsPerPage - 1));
    if (nextRow !== paper.row) {
      released = false;
      stack.classList.add('feed-paper');
    }
    paper.row = nextRow;
    paper.column = Math.max(0, Math.min(limit(), column));
    updatePosition();
  }

  function goToPage(direction) {
    const page = (viewing ? viewedPage : Math.floor(paper.row / rowsPerPage)) + direction;
    if (page < 0 || page >= sheets.length) return;
    if (viewing) showReadPage(page);
    else moveCarriage(page * rowsPerPage, 0);
  }

  function showReadPage(page) {
    viewedPage = page;
    viewport.scrollTop = sheets[page].parentElement.getBoundingClientRect().top
      - sheets[0].parentElement.getBoundingClientRect().top;
    readScrollTarget = viewport.scrollTop;
    updatePageNavigation(page);
  }

  function fitReadPages() {
    const sheetWidth = parseFloat(getComputedStyle(stack).width);
    const scale = Math.min(1, host.clientWidth * 0.9 / sheetWidth);
    if (scale === readerScale) return false;
    readerScale = scale;
    track.style.setProperty('--reader-scale', scale);
    return true;
  }

  function closeRoomMenu() {
    if (roomMenu.getAttribute('aria-expanded') !== 'true') return false;
    roomMenu.setAttribute('aria-expanded', 'false');
    controls.open = false;
    return true;
  }

  function setMode(mode) {
    if (host.dataset.mode === mode) return;
    viewing = mode === 'view';
    host.dataset.mode = mode;
    controls.open = false;
    controls.hidden = viewing;
    input.disabled = viewing;
    viewport.tabIndex = viewing ? 0 : -1;
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    if (viewing) {
      jiggle?.cancel();
      fitReadPages();
      showReadPage(Math.floor(paper.row / rowsPerPage));
    } else {
      viewport.scrollTop = 0;
      resetInput();
      updatePosition();
      if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
    }
  }

  function action(name) {
    if (viewing) return;
    if (name === 'return') typeText('\n');
    if (name === 'tab') typeText('\t');
    if (name === 'backspace') {
      if (paper.column > 0) play('space');
      moveCarriage(paper.row, paper.column - 1);
    }
    if (name === 'release') {
      released = true;
      updatePosition();
    }
    if (name === 'stop' && !stop.disabled) {
      paper.tabs = paper.tabs.includes(paper.column)
        ? paper.tabs.filter((tab) => tab !== paper.column)
        : [...paper.tabs, paper.column].sort((a, b) => a - b);
      updatePosition();
      commit();
    }
    if (name === 'shift') {
      paper.shiftLock = !paper.shiftLock;
      updatePosition();
      commit();
    }
  }

  const keys = { Enter: 'return', Backspace: 'backspace', Tab: 'tab', F2: 'release' };
  const movement = {
    ArrowLeft: () => moveCarriage(paper.row, paper.column - 1),
    ArrowRight: () => moveCarriage(paper.row, paper.column + 1),
    ArrowUp: () => moveCarriage(paper.row - paper.spacing, paper.column),
    ArrowDown: () => moveCarriage(paper.row + paper.spacing, paper.column),
    Home: () => moveCarriage(paper.row, 0),
    End: () => moveCarriage(paper.row, paper.rows[paper.row]?.length ?? 0),
    PageUp: () => goToPage(-1),
    PageDown: () => goToPage(1),
  };

  listen(input, 'keydown', (event) => {
    if (viewing || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      (roomMenu.getClientRects().length ? roomMenu : controlsButton).focus();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey || (event.key === 'Tab' && event.shiftKey)) return;
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      action(keys[event.key]);
    } else if (Object.hasOwn(movement, event.key)) {
      event.preventDefault();
      movement[event.key]();
    } else if (event.key === 'Shift' && paper.shiftLock) {
      action('shift');
    }
  });
  listen(input, 'beforeinput', (event) => {
    if (!event.isComposing && event.inputType.startsWith('delete')) {
      event.preventDefault();
      if (event.inputType.endsWith('Backward')) action('backspace');
      resetInput();
    }
  });
  listen(input, 'input', (event) => {
    if (event.isComposing || awaitingComposition) return;
    if (!['insertCompositionText', 'insertFromComposition'].includes(event.inputType)) {
      typeText(input.value.replace(sentinel, ''));
    }
    resetInput();
  });
  listen(input, 'compositionstart', () => { awaitingComposition = true; });
  listen(input, 'compositionend', (event) => {
    typeText(event.data ?? '');
    resetInput();
    queueMicrotask(() => {
      awaitingComposition = false;
      resetInput();
    });
  });
  listen(input, 'paste', (event) => {
    event.preventDefault();
    typeText(event.clipboardData.getData('text/plain'), true);
    resetInput();
  });
  listen(track, 'click', (event) => {
    if (viewing || event.target === input) return;
    const target = event.target.closest('.type-cell');
    if (target) {
      const row = Number(target.parentElement.dataset.row);
      const column = Number(target.style.getPropertyValue('--col'));
      moveCarriage(row, column);
    }
    input.focus({ preventScroll: true });
  });
  listen(title, 'input', commit);
  listen(roomMenu, 'click', () => {
    if (!closeRoomMenu()) roomMenu.setAttribute('aria-expanded', 'true');
  });
  for (const button of modeButtons) listen(button, 'click', () => {
    setMode(button.dataset.mode);
    if (closeRoomMenu() && document.activeElement !== input) roomMenu.focus();
  });
  listen(window, 'resize', () => {
    if (!roomMenu.getClientRects().length) closeRoomMenu();
    if (viewing && fitReadPages()) showReadPage(viewedPage);
  });
  listen(viewport, 'scroll', () => {
    if (!viewing || sheets.length < 2) return;
    if (Math.abs(viewport.scrollTop - readScrollTarget) < 1) return;
    readScrollTarget = -1;
    const pageStep = sheets[1].parentElement.getBoundingClientRect().top
      - sheets[0].parentElement.getBoundingClientRect().top;
    const maxScroll = viewport.scrollHeight - viewport.clientHeight;
    const page = maxScroll > 0 && viewport.scrollTop >= maxScroll - 1
      ? sheets.length - 1
      : Math.min(sheets.length - 1, Math.floor((viewport.scrollTop + Math.min(80, pageStep / 4)) / pageStep));
    if (page !== viewedPage) {
      viewedPage = page;
      updatePageNavigation(page);
    }
  });
  listen(document, 'pointerdown', (event) => {
    if (!roomTools.contains(event.target) && !roomMenu.contains(event.target)) closeRoomMenu();
    if (controls.open && !controls.contains(event.target)) controls.open = false;
  });
  listen(header, 'keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (controls.open) {
      controls.open = false;
      controlsButton.focus();
    } else if (closeRoomMenu()) {
      roomMenu.focus();
    }
  });
  listen(previousPage, 'click', () => goToPage(-1));
  listen(nextPage, 'click', () => goToPage(1));
  listen(ink, 'change', () => { paper.ink = ink.value; commit(); });
  listen(spacing, 'change', () => { paper.spacing = Number(spacing.value); commit(); });
  listen(sound, 'change', () => {
    settings.sound = sound.checked;
    if (settings.sound) preloadReturnBell();
    onSettingsChange();
  });
  for (const button of host.querySelectorAll('[data-action]')) {
    listen(button, 'click', () => {
      const name = button.dataset.action;
      action(name);
      if (name !== 'stop' && name !== 'shift') {
        controls.open = false;
        closeRoomMenu();
        input.focus({ preventScroll: true });
      }
    });
  }
  async function downloadPage() {
    if (exporting || !body) return;
    exporting = true;
    exportNotice.hidden = true;
    updateDownloads();
    const documentTitle = title.value.trim() || 'Untitled page';
    try {
      const { exportPdf } = await import('./export-pdf.js');
      await document.fonts.ready;
      if (signal.aborted) return;
      const file = await exportPdf(
        sheets.map((impressions) => impressions.parentElement),
        documentTitle,
        viewing ? readerScale : 1,
      );
      const link = document.createElement('a');
      const filename = documentTitle.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-');
      const url = URL.createObjectURL(file);
      link.href = url;
      link.download = `${filename}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      exportNotice.hidden = false;
    } finally {
      exporting = false;
      updateDownloads();
    }
  }
  for (const button of downloads) listen(button, 'click', downloadPage);

  const visual = window.visualViewport;
  if (visual) {
    const fitViewport = () => {
      if (visual.scale === 1) {
        host.style.setProperty('--room-height', `${visual.height}px`);
      }
    };
    fitViewport();
    listen(visual, 'resize', fitViewport);
  }
  resetInput();
  for (const row of Object.keys(paper.rows)) drawLine(Number(row));
  updateDownloads();
  updatePosition();
  if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  return () => controller.abort();
}
