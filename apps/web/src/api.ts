let preparing: Promise<Response> | undefined;
const token = () =>
  document.cookie
    .split('; ')
    .find((v) => v.startsWith('csrfToken='))
    ?.slice(10);
export async function api(path: string, options: RequestInit = {}) {
  if (!path.startsWith('/api/')) throw Error('Expected an API path');
  const headers = new Headers(options.headers);
  if (!['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase())) {
    if (!token())
      await (preparing ??= fetch('/api/health', { cache: 'no-store' }).finally(() => {
        preparing = undefined;
      }));
    const csrf = token();
    if (!csrf) throw Error('Please enable cookies and retry.');
    headers.set('X-CSRF-Token', csrf);
  }
  return fetch(path, { ...options, headers, credentials: 'same-origin', cache: 'no-store' });
}
export async function post(path: string, body: unknown = {}) {
  const res = await api('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(data.error || 'Could not save. Please try again.');
  return data;
}
