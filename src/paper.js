export const margin = 64;
export const overrun = 5;
export const rowsPerPage = 72;
const defaultTabs = Array.from({ length: 7 }, (_, index) => (index + 1) * 8);
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const accents = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '~': '\u0303', '"': '\u0308' };
const shifted = Object.fromEntries(Array.from('`1234567890-=[]\\;,./\'').map((key, index) => [key, '~!@#$%^&*()_+{}|:<>?"'[index]]));

export function* characters(text) {
  for (const { segment } of segmenter.segment(text.replace(/\r\n?/g, '\n'))) yield segment;
}

export function blankPaper() {
  return { rows: {}, row: 0, column: 0, tabs: [...defaultTabs], spacing: 2, ink: 'black', shiftLock: false };
}

export function fromText(text) {
  const paper = blankPaper();
  for (const character of characters(text)) {
    if (character === '\n') {
      advanceLine(paper);
      continue;
    }
    if (paper.column >= margin) advanceLine(paper);
    if (character === '\t') {
      paper.column = nextTab(paper, margin);
      (paper.rows[paper.row] ??= [])[paper.column - 1] ??= null;
    } else {
      stamp(paper, character);
    }
  }
  return paper;
}

export function nextTab(paper, limit) {
  return paper.tabs.find((stop) => stop > paper.column && stop < limit) ?? limit;
}

export function advanceLine(paper) {
  paper.row += Math.min(paper.spacing, rowsPerPage - paper.row % rowsPerPage);
  paper.column = 0;
  paper.rows[paper.row] ??= [];
}

export function stamp(paper, character) {
  const cells = paper.rows[paper.row] ??= [];
  if (character !== ' ') {
    const cell = cells[paper.column] ??= [];
    const glyph = paper.shiftLock ? shifted[character] ?? character.toUpperCase() : character;
    cell.push({ glyph, ink: paper.ink });
  } else {
    cells[paper.column] ??= null;
  }
  paper.column++;
}

function readCell(cell) {
  if (!cell) return ' ';
  const last = cell.at(-1).glyph;
  const letters = cell.filter(({ glyph }) => /\p{L}/u.test(glyph));
  if (letters.length === 1 && cell.length > 1 && cell.every(({ glyph }) => /\p{L}/u.test(glyph) || glyph in accents)) {
    return (letters[0].glyph + cell.filter(({ glyph }) => glyph in accents).map(({ glyph }) => accents[glyph]).join('')).normalize();
  }
  return last;
}

export function readLine(cells) {
  return Array.from(cells ?? [], readCell).join('');
}

export function readPaper(paper) {
  const rows = Object.entries(paper.rows);
  let previousRow = 0;
  let text = '';
  for (const [row, cells] of rows) {
    if (Number(row) > previousRow) text += '\n'.repeat(Math.max(1, Math.round((Number(row) - previousRow) / 2)));
    text += readLine(cells);
    previousRow = Number(row);
  }
  return text;
}
