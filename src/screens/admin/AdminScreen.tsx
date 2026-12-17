import { useCallback, useEffect, useState } from 'react';
import { Logo, LOGO_HEADER_CLASS } from '../../components/AppPrimitives';
import type { Screen } from '../../lib/appTypes';
import { getAdminOverview, isAdministrator, type AdminOverview } from '../../services/api';
import './transactions.css';
import { AdminOverviewCards } from './AdminOverview';
import { AdminPayments } from './AdminPayments';

type Access = 'checking' | 'admin' | 'error';

/** The /admin page. The server decides who is an administrator; anyone else is sent back to the dashboard. It only monitors purchases. */
export function AdminScreen({ onNavigate, email, onLogout }: { onNavigate: (screen: Screen) => void; email?: string; onLogout: () => void }) {
  const [access, setAccess] = useState<Access>('checking');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewError, setOverviewError] = useState('');

  useEffect(() => {
    let live = true;
    isAdministrator()
      .then(isAdmin => {
        if (!live) return;
        if (isAdmin) setAccess('admin');
        else onNavigate('dashboard');
      })
      .catch(() => { if (live) setAccess('error'); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const loadOverview = useCallback(() => {
    getAdminOverview()
      .then(data => { setOverview(data); setOverviewError(''); })
      .catch(error => setOverviewError(error instanceof Error && error.message ? error.message : 'The totals could not be loaded. Try again.'));
  }, []);

  useEffect(() => {
    if (access === 'admin') loadOverview();
  }, [access, loadOverview]);

  return (
    <div className="tx">
      <header className="tx-bar">
        <Logo header className={LOGO_HEADER_CLASS} />
        <span className="tx-badge">Admin</span>
        <span className="tx-tab">Transactions</span>
        <span className="tx-email">{email}</span>
        <button type="button" onClick={onLogout} className="tx-button">Log out</button>
      </header>

      <main className="tx-main">
        <div className="tx-title">
          <h1>Transactions</h1>
          <span className="tx-chip">Monitoring only</span>
          <span className="tx-chip is-test">Test mode · no real money</span>
        </div>
        <p className="tx-sub">Every purchase in one place. Credits are added automatically, so there's nothing to approve here.</p>

        {access === 'checking' && <p role="status" className="tx-muted">Checking your access…</p>}
        {access === 'error' && <p role="alert" className="tx-error">We could not check your access. Refresh the page to try again.</p>}
        {access === 'admin' && (
          <>
            <AdminOverviewCards overview={overview} error={overviewError} />
            <AdminPayments />
          </>
        )}
      </main>
    </div>
  );
}
