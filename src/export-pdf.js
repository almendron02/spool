import { PDFDocument } from 'pdf-lib';

const letter = { width: 612, height: 792 };
const dpi = 300;

function captureSheet(sheet, scale) {
  const bounds = sheet.getBoundingClientRect();
  const glyphs = Array.from(sheet.querySelectorAll('.type-cell > span'), (glyph) => {
    const { left, top } = glyph.getBoundingClientRect();
    const style = getComputedStyle(glyph);
    return {
      text: glyph.textContent,
      x: (left - bounds.left) / scale,
      y: (top - bounds.top) / scale,
      font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
      lineHeight: parseFloat(style.lineHeight),
      ink: style.color,
      opacity: Number(style.opacity),
    };
  });
  return { width: bounds.width / scale, height: bounds.height / scale, glyphs };
}

function drawSheet(context, { width, height, glyphs }) {
  const { canvas } = context;
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  context.globalAlpha = 1;
  context.fillStyle = 'white';
  context.fillRect(0, 0, width, height);

  for (const { text, x, y, font, lineHeight, ink, opacity } of glyphs) {
    context.font = font;
    const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText(text);
    // CSS centers the font box within the line box, while canvas draws from the baseline.
    const baseline = y + (lineHeight + ascent - descent) / 2;
    context.globalAlpha = opacity;
    context.fillStyle = ink;
    context.fillText(text, x, baseline);
  }
}

export async function exportPdf(sheets, title, scale) {
  const pages = sheets.map((sheet) => captureSheet(sheet, scale));
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator('Spool');
  const canvas = document.createElement('canvas');
  canvas.width = letter.width / 72 * dpi;
  canvas.height = letter.height / 72 * dpi;
  const context = canvas.getContext('2d', { alpha: false });
  try {
    for (const layout of pages) {
      const page = pdf.addPage([letter.width, letter.height]);
      if (!layout.glyphs.length) continue;
      drawSheet(context, layout);
      const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!png) throw new Error('Unable to render the PDF sheet.');
      const image = await pdf.embedPng(await png.arrayBuffer());
      await image.embed();
      page.drawImage(image, { x: 0, y: 0, ...letter });
    }
    return new Blob([await pdf.save()], { type: 'application/pdf' });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
