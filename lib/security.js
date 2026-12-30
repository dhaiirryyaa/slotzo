export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  const host = String(req.headers.host || '').toLowerCase();
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && (url.host === host || url.host === 'slotzo.in' || url.host === 'www.slotzo.in');
  } catch {
    return false;
  }
}

export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown');
}

// App sessions stay player-only even outside the original WebView.
export function playerApp(req, includeCookie=true) {
  if ((includeCookie && req.cookies?.['__Host-slotzo-session']?.startsWith('app-')) ||
      req.headers['x-slotzo-client'] === 'player' ||
      String(req.headers['user-agent']).includes('SlotZoAndroid/') ||
      ['mobileCode','mobileGoogle'].includes(req.body?.action)) return true
  try { return new URL(req.headers.referer).pathname === '/mobile.html' }
  catch { return false }
}

export function ownerOperation(req) {
  const {view,mode}=req.query
  if (!view || view==='arena' || view==='analytics' || req.body?.adminEdit) return true
  if (view==='calendar') return ['owner','pastOwner','desk'].includes(mode) ||
    ['approve','decline','block','release','range','open','close'].includes(req.body?.action)
  return view==='surveys' && req.body?.action==='confirm'
}
