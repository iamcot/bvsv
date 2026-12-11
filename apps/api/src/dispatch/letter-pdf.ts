import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import type { DispatchLetterModel, LetterRun } from '@bvsv/shared';

const require = createRequire(import.meta.url);
/** Tinos: cùng số đo với Times New Roman, đủ dấu tiếng Việt (OFL). */
const FONTS = {
  R: require.resolve('@expo-google-fonts/tinos/400Regular/Tinos_400Regular.ttf'),
  B: require.resolve('@expo-google-fonts/tinos/700Bold/Tinos_700Bold.ttf'),
  I: require.resolve('@expo-google-fonts/tinos/400Regular_Italic/Tinos_400Regular_Italic.ttf'),
  BI: require.resolve('@expo-google-fonts/tinos/700Bold_Italic/Tinos_700Bold_Italic.ttf'),
};

export interface LetterImages {
  logo?: Buffer | null;
  photo?: Buffer | null;
}

const SIZE = 13;
const LEFT = 70;
const RIGHT = 540;
const WIDTH = RIGHT - LEFT;

/** Dựng PDF A4 của lệnh điều động theo mẫu công ty; trả về Buffer. */
export function renderDispatchLetterPdf(m: DispatchLetterModel, img: LetterImages = {}): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 45, bottom: 40, left: LEFT, right: 595 - RIGHT },
    info: { Title: m.title, Author: m.companyUpper },
  });
  for (const [k, p] of Object.entries(FONTS)) doc.registerFont(k, p);
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // Tiêu đề: logo bên trái, quốc hiệu bên phải.
  const top = 45;
  if (img.logo) {
    try {
      doc.image(img.logo, LEFT, top, { fit: [72, 72], align: 'center' });
    } catch {
      /* logo hỏng: bỏ qua */
    }
  }
  if (m.website) {
    doc
      .font('B')
      .fontSize(8)
      .text(m.website, LEFT - 14, top + 76, { width: 100, align: 'center' });
  }
  const hx = 160;
  const hw = RIGHT - hx;
  doc
    .font('B')
    .fontSize(SIZE)
    .text('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', hx, top + 8, { width: hw, align: 'center' });
  doc
    .font('B')
    .fontSize(SIZE)
    .text('Độc Lập - Tự Do - Hạnh Phúc', hx, doc.y + 2, { width: hw, align: 'center' });
  const ulw = doc.widthOfString('Độc Lập - Tự Do - Hạnh Phúc');
  doc
    .moveTo(hx + (hw - ulw) / 2, doc.y + 1)
    .lineTo(hx + (hw + ulw) / 2, doc.y + 1)
    .lineWidth(0.6)
    .stroke();

  doc
    .font('I')
    .fontSize(SIZE)
    .text(m.dateLine, LEFT, top + 115, { width: WIDTH, align: 'right' });
  doc.moveDown(1.2);
  doc.font('B').fontSize(15).text(m.title, LEFT, doc.y, { width: WIDTH, align: 'center' });
  doc.moveDown(0.8);

  doc.fontSize(SIZE);
  for (const b of m.basis) {
    doc.font('R').text('-', LEFT + 18, doc.y, { continued: false, lineBreak: false });
    doc.font('I').text(b, LEFT + 34, doc.y, { width: WIDTH - 34 });
    doc.moveDown(0.25);
  }
  doc.moveDown(0.6);

  runs(doc, m.intro, LEFT, WIDTH, 28);
  doc.moveDown(0.8);

  // Ảnh 3x4 bên trái, trích ngang bên phải.
  const py = doc.y;
  const pw = 108;
  const ph = 144;
  if (img.photo) {
    try {
      doc.image(img.photo, LEFT - 10, py, { fit: [pw, ph], align: 'center', valign: 'center' });
    } catch {
      photoBox(doc, LEFT - 10, py, pw, ph);
    }
  } else {
    photoBox(doc, LEFT - 10, py, pw, ph);
  }
  const px = LEFT + pw + 12;
  const pwid = RIGHT - px;
  doc.y = py;
  for (const p of m.profile) {
    const y = doc.y;
    doc.font('I').text(`-${p.label}: `, px, y, { continued: true, width: pwid, lineGap: 2.5 });
    if (p.label === 'Họ và tên') doc.font('BI');
    doc.text(p.value || '', { continued: false, lineGap: 2.5 });
    if (p.extra) {
      const after = doc.y;
      doc
        .font('I')
        .text(`${p.extra.label}: ${p.extra.value}`, px + 150, y, { width: pwid - 150, lineGap: 2.5 });
      doc.y = Math.max(after, doc.y);
    }
  }
  doc.y = Math.max(doc.y, py + ph) + 14;

  runs(doc, m.assignment, LEFT, WIDTH, 28);
  doc.moveDown(0.3);
  doc
    .font('B')
    .text('Lý do: ', LEFT + 28, doc.y, { continued: true })
    .font('R')
    .text(m.reason);
  doc.moveDown(0.3);
  doc.font('R').text(m.effective, LEFT + 28, doc.y);

  // Khối ký: in ra rồi ký tay, đóng dấu.
  doc.moveDown(1.6);
  const sx = 300;
  const sw = RIGHT - sx + 10;
  doc.font('B').text(m.companyUpper, sx, doc.y, { width: sw, align: 'center' });
  if (m.signerTitle) doc.font('B').text(m.signerTitle, sx, doc.y + 2, { width: sw, align: 'center' });
  if (m.signerName) {
    doc.font('B').text(m.signerName, sx, doc.y + 80, { width: sw, align: 'center' });
  }
  doc.end();
  return done;
}

function photoBox(doc: PDFKit.PDFDocument, x: number, y: number, w: number, h: number) {
  doc.save().lineWidth(0.6).dash(3, { space: 3 }).rect(x, y, w, h).stroke().undash().restore();
  doc
    .font('I')
    .fontSize(10)
    .fillColor('#666')
    .text('Ảnh 3x4', x, y + h / 2 - 6, { width: w, align: 'center' })
    .fillColor('black')
    .fontSize(SIZE);
}

/** Đoạn văn trộn chữ thường/đậm, thụt đầu dòng, căn đều. */
function runs(doc: PDFKit.PDFDocument, input: LetterRun[], x: number, width: number, indent: number) {
  // pdfkit bỏ mất khoảng trắng đầu đoạn `continued` khi xuống dòng: dời nó về cuối đoạn trước.
  const parts = input.map((r) => ({ ...r }));
  for (let i = 1; i < parts.length; i++) {
    const cur = parts[i]!;
    if (cur.text.startsWith(' ')) {
      cur.text = cur.text.trimStart();
      parts[i - 1]!.text += ' ';
    }
  }
  parts.forEach((r, i) => {
    doc.font(r.bold ? 'B' : 'R');
    // Tên in đậm không ngắt giữa chừng (pdfkit căn đều sai khi đoạn `continued` bị ngắt dòng).
    const text = r.bold
      ? r.text.trimEnd().replace(/ /g, '\u00a0') + (r.text.endsWith(' ') ? ' ' : '')
      : r.text;
    const last = i === parts.length - 1;
    if (i === 0) doc.text(text, x, doc.y, { width, indent, align: 'justify', continued: !last, lineGap: 3 });
    else doc.text(text, { continued: !last, align: 'justify', lineGap: 3 });
  });
}
