import { Point2D, QuadCorners } from '../types';

export interface SampleAsset {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
  suggestedCorners: QuadCorners;
}

function drawQuadPaper(
  ctx: CanvasRenderingContext2D,
  pts: [Point2D, Point2D, Point2D, Point2D],
  fill: string | CanvasGradient
) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/**
 * Generates a realistic skewed bilingual Arabic/English document photo on a dark desk
 * complete with shadow gradient and slight camera flash glare for testing all scanner tools.
 */
export function generateSampleDocument(): SampleAsset {
  const w = 1200;
  const h = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Dark textured desk background
  const deskGrad = ctx.createLinearGradient(0, 0, w, h);
  deskGrad.addColorStop(0, '#2a2420');
  deskGrad.addColorStop(1, '#181412');
  ctx.fillStyle = deskGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle desk grain
  ctx.fillStyle = 'rgba(255,255,255,0.02)';
  for (let y = 0; y < h; y += 14) {
    ctx.fillRect(0, y, w, 2);
  }

  // Skewed paper quad
  const quad: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 140, y: 120 },
    { x: 1090, y: 185 },
    { x: 1035, y: 1475 },
    { x: 95, y: 1410 },
  ];

  // Drop shadow under paper
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 18;
  drawQuadPaper(ctx, quad, '#f3efe6');
  ctx.restore();

  // Draw offscreen flat document then transform onto skewed plane via strip/affine approximation
  const docW = 920;
  const docH = 1260;
  const doc = document.createElement('canvas');
  doc.width = docW;
  doc.height = docH;
  const d = doc.getContext('2d')!;

  // Slightly warm off-white paper
  const paperGrad = d.createLinearGradient(0, 0, docW, docH);
  paperGrad.addColorStop(0, '#f9f6ee');
  paperGrad.addColorStop(0.6, '#ece8de');
  paperGrad.addColorStop(1, '#dcd7cb');
  d.fillStyle = paperGrad;
  d.fillRect(0, 0, docW, docH);

  // Header band
  d.fillStyle = '#0f4c5c';
  d.fillRect(60, 60, docW - 120, 8);

  // Arabic Title
  d.fillStyle = '#111827';
  d.font = 'bold 42px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  d.textAlign = 'right';
  d.fillText('إشعار اعتماد واستلام مستند رسمي', docW - 70, 140);

  d.fillStyle = '#0f766e';
  d.font = '600 24px "IBM Plex Sans Arabic", sans-serif';
  d.fillText('مؤسسة الإدريسي للخدمات الرقمية والأرشفة', docW - 70, 188);

  // English subtitle
  d.textAlign = 'left';
  d.fillStyle = '#334155';
  d.font = 'bold 24px "IBM Plex Sans Arabic", sans-serif';
  d.fillText('OFFICIAL DOCUMENT RECEIPT & VERIFICATION', 70, 250);

  d.strokeStyle = '#cbd5e1';
  d.lineWidth = 2;
  d.beginPath();
  d.moveTo(70, 278);
  d.lineTo(docW - 70, 278);
  d.stroke();

  // Arabic body paragraphs
  d.textAlign = 'right';
  d.fillStyle = '#1e293b';
  d.font = '500 26px "IBM Plex Sans Arabic", sans-serif';
  const arLines = [
    'التاريخ: 08 ديسمبر 2026',
    'الرقم المرجعي: IDR-2026-8492',
    '',
    'نقر نحن إدارة السجلات الرقمية باستلام ومطابقة نسخة البطاقة',
    'والمستندات المرفقة بصورة واضحة ومعتمدة للأرشفة الإلكترونية.',
    'يُرجى الاحتفاظ بهذا الإشعار للرجوع إليه عند المراجعة أو الطباعة.',
  ];
  arLines.forEach((line, idx) => {
    d.fillText(line, docW - 70, 345 + idx * 46);
  });

  // English block
  d.textAlign = 'left';
  d.fillStyle = '#1e293b';
  d.font = '500 23px "IBM Plex Sans Arabic", sans-serif';
  const enLines = [
    'Reference ID: IDR-2026-8492',
    'Applicant Name: Tariq Al-Mansoor',
    'Status: Approved for Digital Archiving & Print (A4 1:1)',
    'Notes: Please verify legibility of stamps and serial numbers.',
  ];
  enLines.forEach((line, idx) => {
    d.fillText(line, 70, 690 + idx * 42);
  });

  // Table box
  d.strokeStyle = '#64748b';
  d.lineWidth = 2;
  d.strokeRect(70, 880, docW - 140, 150);
  d.beginPath();
  d.moveTo(70, 935);
  d.lineTo(docW - 70, 935);
  d.stroke();

  d.textAlign = 'right';
  d.font = 'bold 22px "IBM Plex Sans Arabic", sans-serif';
  d.fillText('البند                              الحالة                    النسخ', docW - 95, 915);
  d.font = '500 22px "IBM Plex Sans Arabic", sans-serif';
  d.fillText('نموذج الطلب المعتمد           مكتمل ومطابق              1 نسخة', docW - 95, 990);

  // Official blue stamp
  d.save();
  d.translate(230, 1130);
  d.rotate(-0.18);
  d.strokeStyle = 'rgba(29, 78, 216, 0.85)';
  d.lineWidth = 4;
  d.beginPath();
  d.arc(0, 0, 74, 0, Math.PI * 2);
  d.stroke();
  d.beginPath();
  d.arc(0, 0, 60, 0, Math.PI * 2);
  d.stroke();
  d.fillStyle = 'rgba(29, 78, 216, 0.9)';
  d.textAlign = 'center';
  d.font = 'bold 20px "Cairo", sans-serif';
  d.fillText('معتمد رسمياً', 0, -6);
  d.font = '600 15px "IBM Plex Mono", monospace';
  d.fillText('VERIFIED 2026', 0, 22);
  d.restore();

  // Signature line
  d.textAlign = 'right';
  d.fillStyle = '#0f172a';
  d.font = '600 22px "IBM Plex Sans Arabic", sans-serif';
  d.fillText('التوقيع المعتمد: ____________________', docW - 70, 1140);

  // Render document into skewed quad using horizontal strips (smooth perspective-like mapping)
  const strips = 64;
  for (let i = 0; i < strips; i++) {
    const t0 = i / strips;
    const t1 = (i + 1) / strips;
    const lx0 = quad[0].x + (quad[3].x - quad[0].x) * t0;
    const ly0 = quad[0].y + (quad[3].y - quad[0].y) * t0;
    const rx0 = quad[1].x + (quad[2].x - quad[1].x) * t0;
    const ry0 = quad[1].y + (quad[2].y - quad[1].y) * t0;

    const lx1 = quad[0].x + (quad[3].x - quad[0].x) * t1;
    const ly1 = quad[0].y + (quad[3].y - quad[0].y) * t1;

    const stripW = Math.hypot(rx0 - lx0, ry0 - ly0);
    const stripH = Math.hypot(lx1 - lx0, ly1 - ly0) + 1.5;
    const angle = Math.atan2(ry0 - ly0, rx0 - lx0);

    ctx.save();
    ctx.translate(lx0, ly0);
    ctx.rotate(angle);
    ctx.drawImage(
      doc,
      0,
      t0 * docH,
      docW,
      (t1 - t0) * docH + 1,
      0,
      0,
      stripW,
      stripH
    );
    ctx.restore();
  }

  // Diagonal phone/hand shadow overlay across bottom-right
  const shadowOverlay = ctx.createLinearGradient(350, 750, 1100, 1500);
  shadowOverlay.addColorStop(0, 'rgba(15, 23, 42, 0)');
  shadowOverlay.addColorStop(0.45, 'rgba(15, 23, 42, 0.32)');
  shadowOverlay.addColorStop(1, 'rgba(15, 23, 42, 0.45)');
  drawQuadPaper(ctx, quad, shadowOverlay);

  // Subtle flash glare spot top-left
  const glare = ctx.createRadialGradient(420, 360, 15, 420, 360, 210);
  glare.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  glare.addColorStop(1, 'rgba(255, 255, 255, 0)');
  drawQuadPaper(ctx, quad, glare);

  return {
    id: 'sample-doc',
    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
    width: w,
    height: h,
    suggestedCorners: [
      { x: quad[0].x / w, y: quad[0].y / h },
      { x: quad[1].x / w, y: quad[1].y / h },
      { x: quad[2].x / w, y: quad[2].y / h },
      { x: quad[3].x / w, y: quad[3].y / h },
    ],
  };
}

/**
 * Generates realistic ID card Front & Back samples (85.6:54 aspect ratio).
 */
export function generateSampleIdCard(side: 'front' | 'back'): SampleAsset {
  const w = 1000;
  const h = 680;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Desk backdrop
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, w, h);

  // Slightly inset skewed card
  const quad: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 64, y: 52 },
    { x: 942, y: 40 },
    { x: 952, y: 618 },
    { x: 52, y: 632 },
  ];

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  drawQuadPaper(ctx, quad, '#f8fafc');
  ctx.restore();

  const cw = 856;
  const ch = 540;
  const card = document.createElement('canvas');
  card.width = cw;
  card.height = ch;
  const c = card.getContext('2d')!;

  // Subtle card security background
  const bg = c.createLinearGradient(0, 0, cw, ch);
  bg.addColorStop(0, '#f0fdfa');
  bg.addColorStop(0.5, '#ffffff');
  bg.addColorStop(1, '#eff6ff');
  c.fillStyle = bg;
  c.fillRect(0, 0, cw, ch);

  // Top color bar
  c.fillStyle = '#0f766e';
  c.fillRect(0, 0, cw, 82);

  if (side === 'front') {
    c.fillStyle = '#ffffff';
    c.textAlign = 'right';
    c.font = 'bold 28px "Cairo", sans-serif';
    c.fillText('بطاقة التعريف الوطنية النموذجية', cw - 32, 42);
    c.font = '600 15px "IBM Plex Mono", monospace';
    c.fillText('NATIONAL IDENTITY CARD · SAMPLE', cw - 32, 68);

    // Photo placeholder silhouette
    c.fillStyle = '#e2e8f0';
    c.fillRect(34, 118, 175, 225);
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 2;
    c.strokeRect(34, 118, 175, 225);
    c.fillStyle = '#64748b';
    c.beginPath();
    c.arc(121, 192, 42, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(121, 315, 68, Math.PI, 0);
    c.fill();

    // Card fields (Arabic RTL)
    c.fillStyle = '#0f172a';
    c.textAlign = 'right';
    c.font = 'bold 26px "IBM Plex Sans Arabic", sans-serif';
    c.fillText('طارق بن عبد الله المنصور', cw - 34, 152);
    c.font = '500 20px "IBM Plex Sans Arabic", sans-serif';
    c.fillStyle = '#334155';
    c.fillText('TARIQ ABDULLAH AL-MANSOOR', cw - 34, 190);

    c.fillStyle = '#0f172a';
    c.font = '600 21px "IBM Plex Sans Arabic", sans-serif';
    c.fillText('تاريخ الميلاد: 14 / 05 / 1991', cw - 34, 255);
    c.fillText('فصيلة الدم: O+', cw - 34, 298);
    c.fillText('مدينة الإصدار: الرياض', cw - 34, 341);

    // ID Number bar
    c.fillStyle = '#f1f5f9';
    c.fillRect(34, 412, cw - 68, 76);
    c.textAlign = 'center';
    c.fillStyle = '#0f172a';
    c.font = 'bold 34px "IBM Plex Mono", monospace';
    c.fillText('29105140048219', cw / 2, 462);
  } else {
    c.fillStyle = '#ffffff';
    c.textAlign = 'right';
    c.font = 'bold 26px "Cairo", sans-serif';
    c.fillText('البيانات الخلفية للبطاقة', cw - 32, 46);
    c.textAlign = 'left';
    c.font = '600 15px "IBM Plex Mono", monospace';
    c.fillText('BACK SIDE · ID-1 STANDARD', 32, 48);

    // Magnetic/barcode stripe simulation
    c.fillStyle = '#1e293b';
    c.fillRect(0, 108, cw, 56);

    // Details
    c.fillStyle = '#0f172a';
    c.textAlign = 'right';
    c.font = '600 22px "IBM Plex Sans Arabic", sans-serif';
    c.fillText('العنوان: حي النخيل، شارع الملك فهد، مبنى 42', cw - 36, 224);
    c.fillText('تاريخ الإصدار: 2024/03/10  ·  الانتهاء: 2031/03/09', cw - 36, 274);
    c.fillText('جهة الإصدار: الإدارة العامة للأحوال المدنية', cw - 36, 324);

    // Barcode lines
    c.fillStyle = '#0f172a';
    let bx = 42;
    for (let i = 0; i < 42; i++) {
      const barW = i % 3 === 0 ? 5 : i % 2 === 0 ? 2 : 3;
      c.fillRect(bx, 220, barW, 110);
      bx += barW + (i % 4 === 0 ? 5 : 3);
    }

    // MRZ lines
    c.fillStyle = '#f1f5f9';
    c.fillRect(32, 405, cw - 64, 96);
    c.textAlign = 'left';
    c.fillStyle = '#0f172a';
    c.font = '600 22px "IBM Plex Mono", monospace';
    c.fillText('IDSAU29105140048219<<<<<<<<<<<<<<<', 50, 446);
    c.fillText('9105144M3103098SAU<<<<<<<<<<<8', 50, 482);
  }

  // Draw card onto skewed quad
  const strips = 40;
  for (let i = 0; i < strips; i++) {
    const t0 = i / strips;
    const t1 = (i + 1) / strips;
    const lx0 = quad[0].x + (quad[3].x - quad[0].x) * t0;
    const ly0 = quad[0].y + (quad[3].y - quad[0].y) * t0;
    const rx0 = quad[1].x + (quad[2].x - quad[1].x) * t0;
    const ry0 = quad[1].y + (quad[2].y - quad[1].y) * t0;
    const lx1 = quad[0].x + (quad[3].x - quad[0].x) * t1;
    const ly1 = quad[0].y + (quad[3].y - quad[0].y) * t1;

    const stripW = Math.hypot(rx0 - lx0, ry0 - ly0);
    const stripH = Math.hypot(lx1 - lx0, ly1 - ly0) + 1.5;
    const angle = Math.atan2(ry0 - ly0, rx0 - lx0);

    ctx.save();
    ctx.translate(lx0, ly0);
    ctx.rotate(angle);
    ctx.drawImage(card, 0, t0 * ch, cw, (t1 - t0) * ch + 1, 0, 0, stripW, stripH);
    ctx.restore();
  }

  return {
    id: `sample-id-${side}`,
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
    width: w,
    height: h,
    suggestedCorners: [
      { x: quad[0].x / w, y: quad[0].y / h },
      { x: quad[1].x / w, y: quad[1].y / h },
      { x: quad[2].x / w, y: quad[2].y / h },
      { x: quad[3].x / w, y: quad[3].y / h },
    ],
  };
}
