import { useCallback, useEffect, useRef, useState } from 'react';
import { blankPage, updatePage, useStore } from './store';
import type { Lang, Page, Tool } from './types';
import { Toolbar } from './components/Toolbar';
import { PageView } from './components/PageView';
import { HelpDialog } from './components/HelpDialog';
import { StatusBar } from './components/StatusBar';
import { destroyPdf, getPageViewports, loadPdf } from './lib/pdf';
import { computePastedImageRect, normalizeImageBlob } from './lib/image';
import { applyUpdate, dismissUpdate, usePwa } from './lib/pwa';
import { flushNow } from './lib/scribble';
import { FONT_FAMILY, uid } from './lib/ink';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const isPdfFile = (f: File) => /pdf$/i.test(f.type || f.name);
const isDocxFile = (f: File) => /\.docx$/i.test(f.name) || f.type === DOCX_MIME;
const isLegacyDocFile = (f: File) => /\.doc$/i.test(f.name) && !/\.docx$/i.test(f.name);

const TOOL_KEYS: Record<string, Tool> = { s: 'scribble', p: 'pen', h: 'highlighter', e: 'eraser', v: 'select' };
const LANG_KEYS: Record<string, Lang> = { '1': 'vi', '2': 'en', '3': 'ja' };
const LANG_ORDER: Lang[] = ['vi', 'en', 'ja'];

export default function App() {
  const pages = useStore((s) => s.pages);
  const tool = useStore((s) => s.tool);
  const toast = useStore((s) => s.toast);
  const { updateReady } = usePwa();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(() => !localStorage.getItem('inkpad.helpSeen'));
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    void document.fonts.load(`16px ${FONT_FAMILY}`);
  }, []);

  // Đổi công cụ → chuyển ngay cụm nét đang chờ
  useEffect(() => {
    if (tool !== 'scribble') flushNow();
  }, [tool]);

  const fitZoom = useCallback((list: Page[] = useStore.getState().pages) => {
    const sc = scrollerRef.current;
    if (!sc) return 1;
    const maxW = Math.max(...list.map((p) => p.width));
    return Math.max(0.4, Math.min(1.6, (sc.clientWidth - 64) / maxW));
  }, []);

  const setZoom = useCallback(
    (z: number | 'fit') => {
      const v = z === 'fit' ? fitZoom() : Math.max(0.3, Math.min(5, z));
      useStore.getState().set({ zoom: Math.round(v * 100) / 100 });
    },
    [fitZoom],
  );

  useEffect(() => {
    setZoom('fit');
  }, [setZoom]);

  const insertImageBlob = useCallback(async (blob: Blob) => {
    try {
      const normalized = await normalizeImageBlob(blob);
      const st = useStore.getState();
      const sc = scrollerRef.current;

      let targetPage = st.pages[0];
      let centerY = targetPage ? targetPage.height / 2 : 200;

      if (sc && st.pages.length > 0) {
        const scRect = sc.getBoundingClientRect();
        const midY = scRect.top + scRect.height / 2;
        const pageEls = Array.from(sc.querySelectorAll<HTMLElement>('[data-page-id]'));
        let bestEl: HTMLElement | null = null;
        let bestDist = Infinity;

        for (const el of pageEls) {
          const r = el.getBoundingClientRect();
          const dist = midY >= r.top && midY <= r.bottom ? 0 : Math.min(Math.abs(midY - r.top), Math.abs(midY - r.bottom));
          if (dist < bestDist) {
            bestDist = dist;
            bestEl = el;
          }
        }

        if (bestEl) {
          const pid = bestEl.dataset.pageId;
          const found = st.pages.find((p) => p.id === pid);
          if (found) {
            targetPage = found;
            const r = bestEl.getBoundingClientRect();
            const visTop = Math.max(r.top, scRect.top);
            const visBot = Math.min(r.bottom, scRect.bottom);
            const visMid = visBot > visTop ? (visTop + visBot) / 2 : midY;
            centerY = (visMid - r.top) / Math.max(st.zoom, 0.1);
          }
        }
      }

      if (!targetPage) return;
      const rect = computePastedImageRect(normalized.width, normalized.height, targetPage.width, targetPage.height, centerY);
      const imageId = uid();

      st.commit((pages) =>
        updatePage(pages, targetPage.id, (p) => ({
          ...p,
          images: [
            ...p.images,
            { id: imageId, ...rect, src: normalized.src, mimeType: normalized.mimeType },
          ],
        })),
      );
      st.set({
        tool: 'select',
        selectedImage: { pageId: targetPage.id, imageId },
        selected: null,
        lastConverted: null,
      });
      st.showToast('Đã dán ảnh · Kéo để di chuyển, kéo góc để chỉnh cỡ');
    } catch (e) {
      console.error(e);
      useStore.getState().showToast('Không dán được ảnh này: ' + (e as Error).message);
    }
  }, []);

  const openFile = useCallback(
    async (file: File) => {
      if (file.type.startsWith('image/')) {
        await insertImageBlob(file);
        return;
      }
      if (isLegacyDocFile(file)) {
        useStore.getState().showToast('Chưa hỗ trợ file .doc cũ — hãy lưu thành .docx hoặc PDF trong Word');
        return;
      }
      if (isDocxFile(file)) {
        flushNow();
        setBusy(true);
        useStore.getState().showToast('Đang mở file Word…');
        try {
          const { loadDocxAsPages } = await import('./lib/docx');
          const list = await loadDocxAsPages(file);
          const old = useStore.getState().pdfDoc;
          useStore.getState().set({
            pdfDoc: null,
            pdfBytes: null,
            pages: list,
            past: [],
            future: [],
            pending: null,
            lastConverted: null,
            selected: null,
            selectedImage: null,
            editing: null,
            fileName: file.name.replace(/\.docx$/i, ''),
            zoom: fitZoom(list),
          });
          destroyPdf(old);
          scrollerRef.current?.scrollTo({ top: 0 });
          useStore.getState().showToast(`Đã mở file Word (${list.length} trang)`);
        } catch (e) {
          console.error(e);
          useStore.getState().showToast('Không mở được file Word này');
        } finally {
          setBusy(false);
        }
        return;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await loadPdf(bytes);
        const vps = await getPageViewports(doc);
        const list: Page[] = vps.map((vp, i) => ({
          id: uid(),
          width: vp.width,
          height: vp.height,
          pdfIndex: i,
          images: [],
          strokes: [],
          texts: [],
        }));
        const old = useStore.getState().pdfDoc;
        useStore.getState().set({
          pdfDoc: doc,
          pdfBytes: bytes,
          pages: list,
          past: [],
          future: [],
          pending: null,
          lastConverted: null,
          selected: null,
          selectedImage: null,
          editing: null,
          fileName: file.name.replace(/\.pdf$/i, ''),
          zoom: fitZoom(list),
        });
        destroyPdf(old);
        scrollerRef.current?.scrollTo({ top: 0 });
      } catch (e) {
        console.error(e);
        useStore.getState().showToast('Không mở được file PDF này');
      }
    },
    [fitZoom, insertImageBlob],
  );

  // Dán ảnh bằng Ctrl+V (không chặn dán chữ khi đang sửa TextEditor)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const data = e.clipboardData;
      if (!data) return;
      let imgFile: File | null = null;
      for (const item of Array.from(data.items ?? [])) {
        if (item.type.startsWith('image/')) {
          imgFile = item.getAsFile();
          if (imgFile) break;
        }
      }
      if (!imgFile) {
        for (const f of Array.from(data.files ?? [])) {
          if (f.type.startsWith('image/')) {
            imgFile = f;
            break;
          }
        }
      }
      if (!imgFile) return;
      e.preventDefault();
      void insertImageBlob(imgFile);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [insertImageBlob]);

  const newBlank = () => {
    const st = useStore.getState();
    const hasContent = st.pages.some((p) => p.strokes.length || p.texts.length || p.images.length);
    if (hasContent && !confirm('Tạo tài liệu mới? Nội dung chưa xuất sẽ bị mất.')) return;
    destroyPdf(st.pdfDoc);
    st.set({
      pages: [blankPage()],
      pdfDoc: null,
      pdfBytes: null,
      past: [],
      future: [],
      fileName: 'ghi-chu',
      pending: null,
      lastConverted: null,
      selected: null,
      selectedImage: null,
      editing: null,
    });
  };

  const addPage = () => {
    const st = useStore.getState();
    const last = st.pages[st.pages.length - 1];
    st.commit((pages) => [...pages, blankPage(last?.width, last?.height)]);
    setTimeout(() => scrollerRef.current?.scrollTo({ top: scrollerRef.current.scrollHeight, behavior: 'smooth' }), 50);
  };

  const doExport = async () => {
    flushNow();
    setBusy(true);
    try {
      // chờ các cụm đang nhận diện xong
      for (let i = 0; i < 40 && (useStore.getState().recognizing.length || useStore.getState().pending); i++) {
        await new Promise((r) => setTimeout(r, 100));
      }
      const st = useStore.getState();
      const { exportPdf, downloadBytes } = await import('./lib/export');
      const bytes = await exportPdf(st.pages, st.pdfBytes, st.pdfDoc);
      downloadBytes(bytes, `${st.fileName}-da-ghi.pdf`);
      st.showToast('Đã xuất PDF');
    } catch (e) {
      console.error(e);
      useStore.getState().showToast('Xuất PDF thất bại: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copyText = async () => {
    const { collectText, downloadBytes } = await import('./lib/export');
    const text = collectText(useStore.getState().pages);
    if (!text) return useStore.getState().showToast('Chưa có chữ gõ máy nào');
    try {
      await navigator.clipboard.writeText(text);
      useStore.getState().showToast('Đã sao chép toàn bộ chữ vào clipboard');
    } catch {
      downloadBytes(new TextEncoder().encode(text), `${useStore.getState().fileName}.txt`, 'text/plain');
    }
  };

  // Phím tắt – có thể gán vào 8 phím ExpressKey của XP-Pen Deco 640 trong driver
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) return;
      const st = useStore.getState();
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); st.undo(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); st.redo(); }
        else if (k === 's') { e.preventDefault(); void doExport(); }
        else if (k === 'o') { e.preventDefault(); fileRef.current?.click(); }
        return;
      }
      if (e.altKey) return;
      if (TOOL_KEYS[k]) st.set({ tool: TOOL_KEYS[k] });
      else if (LANG_KEYS[k]) st.set({ lang: LANG_KEYS[k] });
      else if (k === 'l') st.set({ lang: LANG_ORDER[(LANG_ORDER.indexOf(st.lang) + 1) % 3] });
      else if (k === '+' || k === '=') setZoom(st.zoom * 1.15);
      else if (k === '-') setZoom(st.zoom / 1.15);
      else if (k === '0') setZoom('fit');
      else if ((k === 'delete' || k === 'backspace') && st.selected) {
        const sel = st.selected;
        st.commit((pages) => pages.map((p) => (p.id === sel.pageId ? { ...p, texts: p.texts.filter((t) => t.id !== sel.textId) } : p)));
        st.set({ selected: null });
      } else if ((k === 'delete' || k === 'backspace') && st.selectedImage) {
        const sel = st.selectedImage;
        st.commit((pages) => pages.map((p) => (p.id === sel.pageId ? { ...p, images: p.images.filter((im) => im.id !== sel.imageId) } : p)));
        st.set({ selectedImage: null });
      } else if (k === 'escape') st.set({ selected: null, selectedImage: null, lastConverted: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setZoom]);

  // Ctrl + lăn chuột = phóng to / thu nhỏ (zoom giữ điểm dưới con trỏ)
  useEffect(() => {
    const sc = scrollerRef.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const st = useStore.getState();
      const old = st.zoom;
      const next = Math.max(0.3, Math.min(5, old * Math.exp(-e.deltaY * 0.0015)));
      const r = sc.getBoundingClientRect();
      const ax = e.clientX - r.left + sc.scrollLeft;
      const ay = e.clientY - r.top + sc.scrollTop;
      st.set({ zoom: next });
      requestAnimationFrame(() => {
        sc.scrollLeft = ax * (next / old) - (e.clientX - r.left);
        sc.scrollTop = ay * (next / old) - (e.clientY - r.top);
      });
    };
    sc.addEventListener('wheel', onWheel, { passive: false });
    return () => sc.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const files = Array.from(e.dataTransfer.files ?? []);
        if (!files.length) return;
        const doc = files.find((f) => isPdfFile(f) || isDocxFile(f) || isLegacyDocFile(f));
        if (doc) {
          void openFile(doc);
          return;
        }
        const imgs = files.filter((f) => f.type.startsWith('image/'));
        for (const img of imgs) void insertImageBlob(img);
      }}
    >
      <Toolbar
        onOpen={() => fileRef.current?.click()}
        onNewBlank={newBlank}
        onAddPage={addPage}
        onExport={doExport}
        onCopyText={copyText}
        onZoom={setZoom}
        onHelp={() => setHelp(true)}
        busy={busy}
      />
      <input
        ref={fileRef}
        type="file"
        accept={`application/pdf,.pdf,.docx,${DOCX_MIME}`}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void openFile(f);
          e.target.value = '';
        }}
      />
      <main ref={scrollerRef} className="scroller">
        <div className="pages">
          {pages.map((p, i) => (
            <PageView key={p.id} page={p} index={i} />
          ))}
          <button className="add-page" onClick={addPage}>
            + Thêm trang trắng
          </button>
        </div>
      </main>
      <StatusBar />
      {updateReady && (
        <div className="update-banner" role="status">
          <span>Đã có phiên bản mới</span>
          <button className="chip" onClick={applyUpdate}>
            Cập nhật ngay
          </button>
          <button className="chip ghost" onClick={dismissUpdate} title="Để sau">
            ×
          </button>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
      {dragOver && <div className="drop-hint">Thả file PDF, Word (.docx) hoặc ảnh vào đây</div>}
      {help && (
        <HelpDialog
          onClose={() => {
            localStorage.setItem('inkpad.helpSeen', '1');
            setHelp(false);
          }}
        />
      )}
    </div>
  );
}
