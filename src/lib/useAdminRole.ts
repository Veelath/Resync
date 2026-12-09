import { useEffect, useState } from 'react';
import { getAdminMe } from '../services/api';

/** Whether the signed-in account is an administrator: null until known. The last answer is remembered per account so the app
 *  opens at once; the server still checks the role on every admin request, so this only decides which screen is drawn. */
export function useAdminRole(userId: string | undefined): boolean | null {
  const [role, setRole] = useState<{ userId: string; admin: boolean } | null>(null);
  useEffect(() => {
    if (!userId) return;
    const key = `resync_admin_${userId}`;
    let stopped = false;
    let saved: string | null = null;
    try { saved = localStorage.getItem(key); } catch { /* storage unavailable */ }
    if (saved) setRole({ userId, admin: saved === '1' });
    // A server that does not answer must not hold an ordinary account on a spinner.
    const giveUp = setTimeout(() => setRole(current => current?.userId === userId ? current : { userId, admin: false }), 5000);
    getAdminMe().then(me => {
      if (stopped) return;
      try { localStorage.setItem(key, me.is_admin ? '1' : '0'); } catch { /* storage unavailable */ }
      setRole({ userId, admin: me.is_admin });
    }).catch(() => { if (!stopped) setRole(current => current?.userId === userId ? current : { userId, admin: false }); });
    return () => { stopped = true; clearTimeout(giveUp); };
  }, [userId]);
  return userId && role?.userId === userId ? role.admin : null;
}
