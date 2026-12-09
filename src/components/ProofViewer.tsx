import { useEffect, useState } from 'react';
import { fetchProof } from '../services/api';

/** The uploaded receipt, fetched with the person's sign-in and shown over the page. */
export function ProofViewer({ paymentId, admin, title, onClose }: { paymentId: string; admin: boolean; title: string; onClose: () => void }) {
  const [file, setFile] = useState<{ url: string; type: string } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let url = '';
    let cancelled = false;
    fetchProof(paymentId, admin).then(blob => {
      if (cancelled) return;
      url = URL.createObjectURL(blob);
      setFile({ url, type: blob.type });
    }).catch(problem => { if (!cancelled) setError(problem instanceof Error ? problem.message : 'The proof could not be opened.'); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [paymentId, admin]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-900/60 p-4" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-xl max-h-[calc(100dvh-2rem)] flex flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
          <b className="text-sm text-gray-900">{title}</b>
          <button type="button" autoFocus onClick={onClose} className="rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer">Close</button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-gray-50 p-3 text-center">
          {error ? <p role="alert" className="p-6 text-sm text-red-700">{error}</p>
            : !file ? <p className="p-6 text-sm text-gray-500">Opening the proof…</p>
            : file.type === 'application/pdf' ? <iframe title={title} src={file.url} className="h-[70vh] w-full rounded-lg border-0 bg-white" />
            : <img src={file.url} alt="Proof of payment" className="mx-auto max-h-[70vh] w-auto max-w-full rounded-lg" />}
        </div>
      </div>
    </div>
  );
}
