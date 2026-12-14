import type { Screen } from './appTypes';

export function readRoute(pathname: string): { screen: Screen; scanId?: string; sample?: boolean; unknown?: boolean } {
  const [rawPath, query = ''] = pathname.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  const paths: Record<string, Screen> = {
    '/': 'home', '/login': 'login', '/signup': 'signup', '/reset-password': 'reset-password',
    '/dashboard': 'dashboard', '/upload': 'upload', '/processing': 'processing', '/admin': 'admin',
    '/privacy': 'privacy', '/terms': 'terms',
  };
  if (path === '/sample') return { screen: 'results', sample: true };
  if (paths[path]) return { screen: paths[path] };
  const match = /^\/results\/([^/]+)$/.exec(path);
  if (match) {
    try { return { screen: 'results', scanId: decodeURIComponent(match[1]) }; }
    catch { /* malformed URL */ }
  }
  // Checkout: /pay/<session>, and /payment/return|cancelled?session=<session>. The session id is kept in scanId.
  const pay = /^\/pay\/([^/]+)$/.exec(path);
  if (pay) {
    try { return { screen: 'pay', scanId: decodeURIComponent(pay[1]) }; }
    catch { /* malformed URL */ }
  }
  if (path === '/payment/return' || path === '/payment/cancelled') {
    const session = new URLSearchParams(query.split('#')[0]).get('session') || undefined;
    return { screen: path === '/payment/return' ? 'payment-return' : 'payment-cancelled', scanId: session };
  }
  return { screen: 'home', unknown: true };
}

export function routePath(screen: Screen, scanId?: string, sample = false): string {
  if (sample) return '/sample';
  if (screen === 'results') return scanId ? `/results/${encodeURIComponent(scanId)}` : '/dashboard';
  if (screen === 'pay') return scanId ? `/pay/${encodeURIComponent(scanId)}` : '/dashboard';
  if (screen === 'payment-return' || screen === 'payment-cancelled') {
    return `/payment/${screen === 'payment-return' ? 'return' : 'cancelled'}?session=${encodeURIComponent(scanId ?? '')}`;
  }
  return screen === 'home' ? '/' : `/${screen}`;
}
