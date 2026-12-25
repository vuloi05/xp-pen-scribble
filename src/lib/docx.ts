import { renderAsync } from 'docx-preview';
import { domToCanvas } from 'modern-screenshot';
import type { Page } from '../types';
import { uid } from './ink';

function findBestBreakRow(ctx: CanvasRenderingContext2D, width: number, height: number, targetY: number): number {
  const lo = Math.max(1, targetY - 80);
  const hi = Math.min(height - 1, targetY + 40);
  if (lo >= hi) return Math.min(height, Math.max(1, targetY));

  const bandH = hi - lo + 1;
  const data = ctx.getImageData(0, lo, width, bandH).data;
  const rowStride = width * 4;
  const pxStride = 4;

  let bestY = targetY;
  let bestScore = Infinity;

  for (let row = 0; row < bandH; row++) {
    let ink = 0;
    const base = row * rowStride;
    for (let x = 0; x < width; x += pxStride) {
      const i = base + x * 4;
      if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) ink++;
    }
    const y = lo + row;
    // Ưu tiên hàng hoàn toàn trắng, và gần targetY nhất khi cùng mức trắng
    const score = ink * 1000 + Math.abs(y - targetY);
    if (score < bestScore) {
      bestScore = score;
      bestY = y;
      if (ink === 0 && Math.abs(y - targetY) <= 4) break;
    }
  }

  return bestY;
}

/**
 * Đọc và chuyển đổi file Word (.docx) thành các trang nền PNG độ phân giải 2x
 * hoàn toàn trên trình duyệt (offline, không upload file).
 */
export async function loadDocxAsPages(file: File): Promise<Page[]> {
  const buf = await file.arrayBuffer();

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = '1200px';
  host.style.background = '#ffffff';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';

  const styleEl = document.createElement('div');
  const contentEl = document.createElement('div');
  host.appendChild(styleEl);
  host.appendChild(contentEl);
  document.body.appendChild(host);

  try {
    await renderAsync(buf, contentEl, styleEl, {
      className: 'docx-render',
      inWrapper: false,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
      useBase64URL: true,
      experimental: true,
    });

    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    const imgs = Array.from(contentEl.querySelectorAll('img'));
    await Promise.allSettled(
      imgs.map((img) => (typeof img.decode === 'function' ? img.decode() : Promise.resolve())),
    );

    const sections = Array.from(contentEl.querySelectorAll('section'));
    const targets: HTMLElement[] = sections.length > 0 ? sections : [contentEl];
    const pages: Page[] = [];

    for (const sec of targets) {
      sec.style.backgroundColor = '#ffffff';
      sec.style.boxShadow = 'none';
      sec.style.margin = '0';

      const secW = sec.offsetWidth || 794;
      const canvas = await domToCanvas(sec, {
        scale: 2,
        backgroundColor: '#ffffff',
      });

      if (canvas.width <= 0 || canvas.height <= 0) continue;

      const pageW = Math.round(secW * 0.75);
      const targetSliceH = Math.round(canvas.width * (842 / 595));

      if (canvas.height <= targetSliceH * 1.15) {
        const pageH = Math.round((canvas.height / canvas.width) * pageW);
        pages.push({
          id: uid(),
          width: pageW,
          height: pageH,
          pdfIndex: null,
          bgImage: canvas.toDataURL('image/png'),
          images: [],
          strokes: [],
          texts: [],
        });
        continue;
      }

      const srcCtx = canvas.getContext('2d');
      let startY = 0;
      while (startY < canvas.height - 20) {
        const remaining = canvas.height - startY;
        let endY: number;
        if (remaining <= targetSliceH * 1.15) {
          endY = canvas.height;
        } else if (srcCtx) {
          endY = findBestBreakRow(srcCtx, canvas.width, canvas.height, startY + targetSliceH);
        } else {
          endY = startY + targetSliceH;
        }

        const sliceH = Math.max(1, endY - startY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceH;
        const sliceCtx = sliceCanvas.getContext('2d')!;
        sliceCtx.fillStyle = '#ffffff';
        sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        sliceCtx.drawImage(canvas, 0, startY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);

        pages.push({
          id: uid(),
          width: pageW,
          height: Math.round((sliceH / canvas.width) * pageW),
          pdfIndex: null,
          bgImage: sliceCanvas.toDataURL('image/png'),
          images: [],
          strokes: [],
          texts: [],
        });

        startY = endY;
      }
    }

    if (!pages.length) {
      throw new Error('Không tìm thấy nội dung trang nào trong file Word');
    }
    return pages;
  } finally {
    host.remove();
  }
}
