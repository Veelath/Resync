import { useEffect, useRef, useState } from 'react';
import { renderWord } from '../lib/renderWord';
import { createRequestToken } from '../lib/requestToken';
import { INITIAL_ELEMENTS, MAX_ELEMENTS, nextBudget, createPreviewGuard } from '../lib/docxPreview';

export function DocxPreview({ file, onFailed, autoLoad = true }: { file: File; onFailed: () => void; autoLoad?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const styles = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker | null>(null);
  const token = useRef(createRequestToken());
  const loaded = useRef(false);
  const callback = useRef(onFailed);
  callback.current = onFailed;
  const [budget, setBudget] = useState(INITIAL_ELEMENTS);
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [truncated, setTruncated] = useState(false);
  const [scale, setScale] = useState(1);
  const [hasContent, setHasContent] = useState(false);

  useEffect(() => {
    const instance = new Worker(new URL('../lib/docxPreview.worker.ts', import.meta.url), { type: 'module' });
    worker.current = instance;
    loaded.current = false;
    setBudget(INITIAL_ELEMENTS);
    setHasContent(false);
    return () => { token.current.invalidate(); instance.terminate(); worker.current = null; };
  }, [file]);

  useEffect(() => {
    const instance = worker.current;
    if (!instance) return;
    token.current.invalidate();
    const current = token.current.current();
    const fail = () => { if (current()) { instance.terminate(); callback.current(); } };
    const guard = createPreviewGuard(fail);
    setStatus('loading');
    instance.onmessage = async event => {
      if (!current() || !guard.isActive()) return;
      if (event.data.error) { guard.cancel(); fail(); return; }
      const end = performance.now();
      performance.measure('docx-preview-worker', { start: Math.max(0, end - event.data.workerMs), end });
      try {
        const drawn = await renderWord(event.data.bytes);
        if (!current() || !guard.isActive()) return;
        await drawn.paginate();
        if (!current() || !guard.isActive()) return;
        if (!guard.finish()) return;
        styles.current?.replaceChildren(...drawn.styles.childNodes);
        host.current?.replaceChildren(...drawn.body.childNodes);
        setHasContent(true);
        setTruncated(event.data.truncated);
        setStatus('ready');
        if (autoLoad && event.data.truncated && budget < MAX_ELEMENTS) setTimeout(() => { if (current()) setBudget(MAX_ELEMENTS); }, 0);
      } catch { guard.cancel(); fail(); }
    };
    instance.onerror = () => { guard.cancel(); fail(); };
    instance.postMessage({ file: loaded.current ? undefined : file, budget });
    loaded.current = true;
    return () => { guard.cancel(); token.current.invalidate(); };
  }, [file, budget, autoLoad]);

  useEffect(() => {
    const outer = host.current?.parentElement;
    if (!outer || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const page = host.current?.querySelector<HTMLElement>('section.docx');
      // The whole page width always fits, so the preview only scrolls up and down, never sideways.
      if (page) setScale(Math.min(1, Math.max(0.3, (outer.clientWidth - 8) / page.offsetWidth)));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(outer); fit();
    return () => observer.disconnect();
  }, [status]);

  return <>
    <style>{`.confirm-docx-scroll:focus-visible { outline: 3px solid #2b25c8; outline-offset: -3px; } .confirm-docx .docx-wrapper { background: transparent !important; padding: 4px 0 !important; width: max-content; min-width: 100%; display: flex; flex-direction: column; align-items: center; } .confirm-docx section.docx { box-shadow: 0 1px 8px rgba(11,15,61,.14); margin-bottom: 14px !important; }`}</style>
    <div ref={styles} />
    {status === 'loading' && !hasContent && <div className="uf-loading" role="status" aria-live="polite">
      <span className="uf-spinner" aria-hidden="true" />
      <b>Reading your document</b>
      <span className="uf-loading-step">Preparing your pages. Long papers take a little longer.</span>
      <span className="uf-skeleton" aria-hidden="true"><i style={{ width: '92%' }} /><i style={{ width: '78%' }} /><i style={{ width: '86%' }} /><i style={{ width: '54%' }} /></span>
    </div>}
    {status === 'loading' && hasContent && <p role="status">Opening more pages...</p>}
    <div role="region" aria-label="Document preview" tabIndex={0} className="confirm-docx-scroll keep-light" style={{ height: hasContent ? 'clamp(300px, calc(100vh - 200px), 880px)' : 0, overflowY: 'auto', overflowX: 'hidden' }}>
      <div className="confirm-docx" ref={host} style={{ zoom: scale, visibility: hasContent ? 'visible' : 'hidden' }} />
    </div>
    {hasContent && <>
      {!autoLoad && truncated && budget < MAX_ELEMENTS && <button type="button" className="uf-btn is-ghost is-sm" disabled={status === 'loading'} onClick={() => { setStatus('loading'); setBudget(nextBudget(budget)); }}>Show more</button>}
    </>}
  </>;
}
