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
