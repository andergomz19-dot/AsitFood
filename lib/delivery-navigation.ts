// Maps URLs open the navigation app; no server-side API or location tracking.
export function deliveryNavigationUrl(address: string, postalCode?: string | null): string | null {
  const clean = address.trim();
  if (!clean) return null;
  const postal = postalCode && /^\d{5}$/.test(postalCode) && !new RegExp('\\b' + postalCode + '\\b').test(clean) ? 'CP ' + postalCode : '';
  const destination = [clean, postal, 'México'].filter(Boolean).join(', ');
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', destination);
  url.searchParams.set('travelmode', 'two-wheeler');
  url.searchParams.set('dir_action', 'navigate');
  return url.toString().length <= 2048 ? url.toString() : null;
}
