export const MAX_IMAGE_DIM = 2000;

export interface NormalizedImage {
  src: string;
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không đọc được dữ liệu ảnh'));
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không giải mã được định dạng ảnh này'));
    img.src = url;
  });
}

function hasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  const step = 16 * 4;
  for (let i = 3; i < data.length; i += step) {
    if (data[i] < 250) return true;
  }
  return false;
}

/**
 * Chuẩn hoá ảnh dán từ clipboard / kéo-thả về PNG hoặc JPEG (pdf-lib chỉ nhúng được 2 loại này),
 * đồng thời giới hạn kích thước tối đa để giữ file PDF xuất ra gọn nhẹ.
 */
export async function normalizeImageBlob(blob: Blob): Promise<NormalizedImage> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadHtmlImage(objectUrl);
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    if (natW <= 0 || natH <= 0) throw new Error('Kích thước ảnh không hợp lệ');

    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(natW, natH));
    const tw = Math.max(1, Math.round(natW * scale));
    const th = Math.max(1, Math.round(natH * scale));

    if (scale === 1) {
      if (blob.type === 'image/jpeg') {
        const src = await blobToDataUrl(blob);
        return { src, mimeType: 'image/jpeg', width: tw, height: th };
      }
      if (blob.type === 'image/png' && blob.size <= 2_500_000) {
        const src = await blobToDataUrl(blob);
        return { src, mimeType: 'image/png', width: tw, height: th };
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không khởi tạo được canvas để xử lý ảnh');

    ctx.drawImage(img, 0, 0, tw, th);

    const alpha = blob.type !== 'image/jpeg' && hasTransparency(ctx, tw, th);
    if (alpha || blob.type === 'image/png') {
      return { src: canvas.toDataURL('image/png'), mimeType: 'image/png', width: tw, height: th };
    }

    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, tw, th);
    return { src: canvas.toDataURL('image/jpeg', 0.92), mimeType: 'image/jpeg', width: tw, height: th };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function computePastedImageRect(
  imgW: number,
  imgH: number,
  pageW: number,
  pageH: number,
  centerY: number,
): { x: number; y: number; w: number; h: number } {
  const rawW = imgW * 0.75;
  const rawH = imgH * 0.75;
  const maxW = Math.max(40, pageW * 0.72);
  const maxH = Math.max(40, pageH * 0.65);

  const scale = Math.min(1, maxW / Math.max(rawW, 1), maxH / Math.max(rawH, 1));
  let w = rawW * scale;
  let h = rawH * scale;

  const minSide = Math.min(w, h);
  if (minSide < 40 && minSide > 0) {
    const up = Math.min(40 / minSide, maxW / w, maxH / h);
    if (up > 1) {
      w *= up;
      h *= up;
    }
  }

  w = Math.round(w * 10) / 10;
  h = Math.round(h * 10) / 10;
  const x = Math.max(12, (pageW - w) / 2);
  const maxY = Math.max(16, pageH - h - 16);
  const y = Math.min(maxY, Math.max(16, centerY - h / 2));

  return { x, y, w, h };
}
