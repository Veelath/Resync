import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Logo } from '../components/AppPrimitives';
import { LottieLoader } from '../components/LottieLoader';
import { askForDesktopAlerts, desktopAlertsState } from '../components/ScanNotifications';
import type { Screen } from '../lib/appTypes';
import { getScanStatus, subscribeScanStatus } from '../services/api';
import { estimatedProgress, failureTitle, scanProgress } from '../lib/scanWait';
import { ResyMascot } from './results/ResyMascot';
import { resyLine } from './resyLines';
import './processing-screen.css';

export function ProcessingScreen({ onNavigate, outcome, startedAt, words, sending }: { onNavigate: (s: Screen) => void; outcome: { message: string; kind: string; failureKind?: string } | null; startedAt: number; words: number | null; sending: boolean }) {
  const status = useSyncExternalStore(subscribeScanStatus, getScanStatus);
  const [alerts, setAlerts] = useState(desktopAlertsState);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const [progress, setProgress] = useState(() => estimatedProgress(Date.now() - startedAt));
  // The backend's real progress when it reports one; the time curve only before that (an older backend, or right after a restart).
  // The time curve alone crawled for minutes and then jumped from about 30% to 100% when a short scan finished.
  // While the server cannot be reached nothing is known to be happening, so the bar holds still.
  const paused = !sending && !!status?.reconnecting;
  useEffect(() => { if (!paused) setProgress(previous => status?.completed ? 100 : Math.max(previous, scanProgress(status?.progress, now - startedAt))); }, [now, startedAt, paused, status?.completed, status?.progress]);
  const active = sending ? { label: 'Sending your manuscript', detail: 'Please keep this page open while your manuscript is sent.' } : { label: paused ? 'Paused: waiting for the server' : 'Your scan is in progress', detail: 'We will let you know when your report is ready.' };
  const note = sending ? null : outcome?.kind === 'info' ? outcome.message : status?.info || status?.message;
  const info = note && !/^Waiting for the AI/i.test(note) ? note : null;   // the pause between AI requests is normal; Resy keeps the student company instead
  // The page is held still: instead of scrolling, the content shrinks until all of it is on the screen.
  const content = useRef<HTMLDivElement>(null);
  const fit = () => {
    const box = content.current;
    if (!box) return;
    box.style.zoom = '1';
    box.style.zoom = String(Math.min(1, (window.innerHeight - 24) / box.scrollHeight));
  };
  useLayoutEffect(fit);
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }, []);

  const line = resyLine(now - startedAt, progress, sending, paused);
  const resy = <>
    <ResyMascot width={120} score={paused ? 0 : undefined} />
    <p key={line} className="processing-screen__bubble" role={paused ? 'status' : undefined}>{line}</p>
  </>;

  return <main className="processing-screen">
    <div className="processing-screen__texture" aria-hidden="true" /><div className="processing-screen__glow" aria-hidden="true" />
    <div className="processing-screen__content" ref={content}>
      <div className="processing-screen__hero">
        {!sending && <LottieLoader className="processing-screen__orbit" />}
        <div className="processing-screen__logo"><Logo className="processing-screen__logo-image" /></div>
        <span className="processing-screen__chip processing-screen__chip--links"><i />Section links</span>
        <span className="processing-screen__chip processing-screen__chip--citations"><i />Citations</span>
        <span className="processing-screen__chip processing-screen__chip--suggestions"><i />AI explanations</span>
      </div>
      {outcome?.kind === 'failed' ? <section className="processing-screen__card" role="alert"><h1>{failureTitle(outcome.failureKind)}</h1><p>{outcome.message}</p><button type="button" className="processing-screen__leave" style={{background: '#1a1fcc', color: 'white'}} onClick={() => onNavigate('upload')}>Start again</button></section> : <>
        <h1>{sending ? 'Sending your manuscript' : 'Analyzing your manuscript'}</h1>
        {!outcome && <div className="processing-screen__resy">{resy}</div>}
        {info && <section className="processing-screen__card" role="status"><p>{info}</p>{outcome && <button type="button" className="processing-screen__leave" style={{background: '#1a1fcc', color: 'white'}} onClick={() => onNavigate('upload')}>Start again</button>}</section>}
        {!outcome && <section className="processing-screen__card" aria-label="Scan progress">
          <div className="processing-screen__progress-heading"><span className="processing-screen__progress-label"><i aria-hidden="true" />{active.label}…</span><span className="processing-screen__percent" aria-hidden="true">{progress}%</span></div>
          <div className="processing-screen__progress-track" role="progressbar" aria-busy={!status?.completed && !paused} aria-label="Manuscript analysis progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><div className="processing-screen__progress-fill" style={{ width: `${progress}%` }} /></div>
          {sending && <p className="processing-screen__keep-open" role="status">{active.detail}</p>}
        </section>}
        {!sending && <><p className="processing-screen__keep-open"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>Feel free to close this page. Your report will be on your dashboard when it is done.</p>
        <button type="button" className="processing-screen__leave" onClick={() => onNavigate('dashboard')}>Continue in background</button>
        {alerts === 'default' && <button type="button" className="processing-screen__link" onClick={() => { void askForDesktopAlerts().then(setAlerts); }}>Turn on computer notifications, so you hear about it even in another app</button>}</>}
      </>}
    </div>
    {/* On a wide screen Resy walks around the page while it talks; a narrow one keeps it still under the title. */}
    {!outcome && <div className={`processing-screen__walker ${paused || sending ? 'is-still' : ''}`}>
      <span className="processing-screen__trail" aria-hidden="true"><i /><i /><i /></span>
      {resy}
    </div>}
  </main>;
}
