import { memo, useRef } from 'react';
import type { ImageItem } from '../types';
import { updateImage, updatePage, useStore } from '../store';

type Corner = 'nw' | 'ne' | 'sw' | 'se';

type DragState =
  | {
      kind: 'move';
      id: number;
      sx: number;
      sy: number;
      ox: number;
      oy: number;
      moved: boolean;
    }
  | {
      kind: 'resize';
      corner: Corner;
      id: number;
      sx: number;
      sy: number;
      ox: number;
      oy: number;
      ow: number;
      oh: number;
      moved: boolean;
    };

const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];

interface BoxProps {
  pageId: string;
  img: ImageItem;
  interactive: boolean;
  isSelected: boolean;
  zoom: number;
}

export const ImageBox = memo(function ImageBox({ pageId, img, interactive, isSelected, zoom }: BoxProps) {
  const drag = useRef<DragState | null>(null);
  const handleSize = Math.max(8, 10 / Math.max(zoom, 0.3));
  const half = handleSize / 2;

  const startMove = (e: React.PointerEvent) => {
    if (!interactive) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    useStore.getState().set({
      selectedImage: { pageId, imageId: img.id },
      selected: null,
      lastConverted: null,
    });
    drag.current = {
      kind: 'move',
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      ox: img.x,
      oy: img.y,
      moved: false,
    };
  };

  const startResize = (corner: Corner) => (e: React.PointerEvent) => {
    if (!interactive) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    useStore.getState().set({
      selectedImage: { pageId, imageId: img.id },
      selected: null,
      lastConverted: null,
    });
    drag.current = {
      kind: 'resize',
      corner,
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      ox: img.x,
      oy: img.y,
      ow: img.w,
      oh: img.h,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    const curZoom = useStore.getState().zoom;
    const dx = (e.clientX - d.sx) / curZoom;
    const dy = (e.clientY - d.sy) / curZoom;

    if (!d.moved) {
      if (Math.hypot(dx, dy) < 2) return;
      d.moved = true;
      useStore.getState().snapshot();
    }

    if (d.kind === 'move') {
      useStore
        .getState()
        .mutate((pages) => updateImage(pages, pageId, img.id, (x) => ({ ...x, x: d.ox + dx, y: d.oy + dy })));
      return;
    }

    const aspect = d.ow / Math.max(d.oh, 1);
    const minW = aspect >= 1 ? 24 * aspect : 24;
    const signX = d.corner === 'ne' || d.corner === 'se' ? 1 : -1;
    const signY = d.corner === 'sw' || d.corner === 'se' ? 1 : -1;
    const candW = d.ow + signX * dx;
    const candH = d.oh + signY * dy;
    const useWidth = Math.abs(dx) / Math.max(d.ow, 1) >= Math.abs(dy) / Math.max(d.oh, 1);
    let w = useWidth ? candW : candH * aspect;
    if (w < minW) w = minW;
    const h = w / aspect;

    const anchorX = signX === 1 ? d.ox : d.ox + d.ow;
    const anchorY = signY === 1 ? d.oy : d.oy + d.oh;
    const x = signX === 1 ? anchorX : anchorX - w;
    const y = signY === 1 ? anchorY : anchorY - h;

    useStore
      .getState()
      .mutate((pages) =>
        updateImage(pages, pageId, img.id, (cur) => ({ ...cur, x, y, w, h })),
      );
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current?.id === e.pointerId) {
      e.stopPropagation();
      drag.current = null;
    }
  };

  return (
    <div
      className={`image-item${interactive ? ' interactive' : ''}${isSelected ? ' selected' : ''}`}
      style={{ left: img.x, top: img.y, width: img.w, height: img.h }}
      onPointerDown={startMove}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => {
        if (interactive) e.stopPropagation();
      }}
    >
      <img src={img.src} alt="" draggable={false} />
      {interactive &&
        isSelected &&
        CORNERS.map((corner) => {
          const style: React.CSSProperties = {
            width: handleSize,
            height: handleSize,
            top: corner.startsWith('n') ? -half : undefined,
            bottom: corner.startsWith('s') ? -half : undefined,
            left: corner.endsWith('w') ? -half : undefined,
            right: corner.endsWith('e') ? -half : undefined,
          };
          return (
            <div
              key={corner}
              className={`resize-handle ${corner}`}
              style={style}
              onPointerDown={startResize(corner)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            />
          );
        })}
    </div>
  );
});

export function ImageActions({
  pageId,
  pageW,
  pageH,
  img,
  zoom,
}: {
  pageId: string;
  pageW: number;
  pageH: number;
  img: ImageItem;
  zoom: number;
}) {
  const st = useStore.getState;
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  const top = (img.y + img.h) * zoom + 8;

  const scaleBy = (k: number) => {
    st().commit((pages) =>
      updateImage(pages, pageId, img.id, (cur) => {
        const aspect = cur.w / Math.max(cur.h, 1);
        const minW = aspect >= 1 ? 24 * aspect : 24;
        const maxW = Math.min(pageW - 8, (pageH - 8) * aspect);
        const w = Math.max(minW, Math.min(maxW, cur.w * k));
        const h = w / aspect;
        const cx = cur.x + cur.w / 2;
        const cy = cur.y + cur.h / 2;
        const x = Math.max(0, Math.min(pageW - w, cx - w / 2));
        const y = Math.max(0, Math.min(pageH - h, cy - h / 2));
        return { ...cur, x, y, w, h };
      }),
    );
  };

  const remove = () => {
    st().commit((pages) =>
      updatePage(pages, pageId, (p) => ({
        ...p,
        images: p.images.filter((item) => item.id !== img.id),
      })),
    );
    st().set({ selectedImage: null });
  };

  return (
    <div
      className="text-actions image-actions"
      style={{ left: Math.max(0, img.x * zoom), top }}
      onPointerDown={stop}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <button className="chip ghost" title="Thu nhỏ ảnh" onClick={() => scaleBy(1 / 1.15)}>
        Thu nhỏ
      </button>
      <button className="chip ghost" title="Phóng to ảnh" onClick={() => scaleBy(1.15)}>
        Phóng to
      </button>
      <span className="sep" />
      <button className="chip danger" title="Xoá ảnh (Delete)" onClick={remove}>
        Xoá
      </button>
    </div>
  );
}
