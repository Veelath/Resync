import { useCallback, useEffect, useState } from 'react';
import { Logo, LOGO_HEADER_CLASS } from '../../components/AppPrimitives';
import type { Screen } from '../../lib/appTypes';
import { getAdminOverview, isAdministrator, type AdminOverview } from '../../services/api';
import '../upload-flow.css';
import { AdminOverviewCards } from './AdminOverview';
import { AdminPayments } from './AdminPayments';

type Access = 'checking' | 'admin' | 'error';

/** The /admin page. The server decides who is an administrator; anyone else is sent back to the dashboard. */
export function AdminScreen({ onNavigate }: { onNavigate: (screen: Screen) => void }) {
  const [access, setAccess] = useState<Access>('checking');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewError, setOverviewError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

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
  }, [access, reloadKey, loadOverview]);

  return (
    <div className="min-h-full bg-[#f8f9ff]">
      <header className="sticky top-0 z-30 bg-white border-b">
        <div className="px-4 sm:px-6 md:px-10 lg:px-16 xl:px-20 flex items-center gap-3" style={{ height: 64 }}>
          <button type="button" aria-label="Dashboard" onClick={() => onNavigate('dashboard')} className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1fcc]">
            <Logo header className={LOGO_HEADER_CLASS} />
          </button>
          <span className="text-sm font-bold text-gray-800">Admin</span>
          <div className="flex-1" />
          <button type="button" onClick={() => onNavigate('dashboard')} className="uf-btn is-ghost is-sm">Back to dashboard</button>
        </div>
      </header>

      <main className="uf" style={{ minHeight: 'auto', background: 'transparent' }}>
        <div className="uf-wrap" style={{ paddingTop: 28, paddingBottom: 40 }}>
          <div className="uf-head">
            <div>
              <div className="uf-eb">Administrator</div>
              <h1 className="uf-h1">Transactions</h1>
              <p className="uf-sub">Credits are added as soon as a student buys. Check each receipt, then confirm it or reject it and take back its unused credits.</p>
            </div>
          </div>

          {access === 'checking' && <p role="status" style={{ color: '#7d7b9e', fontSize: 14 }}>Checking your access…</p>}
          {access === 'error' && <p role="alert" style={{ color: '#b42318', fontSize: 14 }}>We could not check your access. Refresh the page to try again.</p>}
          {access === 'admin' && (
            <>
              <AdminOverviewCards overview={overview} error={overviewError} />
              <AdminPayments reloadKey={reloadKey} onChanged={() => setReloadKey(key => key + 1)} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
