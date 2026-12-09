import { useEffect, useRef, useState } from 'react';
import { fetchProof } from '../../services/api';

/** The student's receipt shown on the payment itself. Fetched with the admin's sign-in once the card scrolls into view. */
export function ProofThumb({ paymentId, reference, onOpen }: { paymentId: string; reference: string; onOpen: () => void }) {
  const box = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  const [file, setFile] = useState<{ url: string; type: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (visible || !box.current) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setVisible(true); }, { rootMargin: '300px' });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let url = '';
    let cancelled = false;
    fetchProof(paymentId, true).then(blob => {
      if (cancelled) return;
      url = URL.createObjectURL(blob);
      setFile({ url, type: blob.type });
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [visible, paymentId]);

  return (
    <button ref={box} type="button" onClick={onOpen} aria-label={`Open proof for ${reference}`} className="adm-thumb">
      {failed ? 'Proof did not load. Tap to retry.'
        : !file ? 'Loading proof…'
        : file.type === 'application/pdf' ? 'PDF receipt · open'
        : <img src={file.url} alt="Proof of payment" />}
    </button>
  );
}
