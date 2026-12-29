import { createServerOnlyFn } from '@tanstack/react-start';
import { getRequestHeader, getRequestIP } from '@tanstack/react-start/server';
import { parseTrustedProxies, readVisitorAddress } from '../proxy';

/**
 * `fetch` for LibreChat's API, and the only place that calls it. With `ADMIN_PANEL_TRUST_PROXY` set,
 * the request names the visitor it is made for in `X-Forwarded-For`, as that header's single entry.
 */
export const fetchLibreChat = createServerOnlyFn(
  (url: string, init?: RequestInit): Promise<Response> => {
    const proxies = parseTrustedProxies(process.env.ADMIN_PANEL_TRUST_PROXY);
    if (proxies === undefined) return fetch(url, init);

    const visitor = readVisitorAddress(
      proxies,
      getRequestIP(),
      getRequestHeader('x-forwarded-for'),
    );
    if (!visitor) return fetch(url, init);

    const headers = new Headers(init?.headers);
    headers.set('X-Forwarded-For', visitor);
    return fetch(url, { ...init, headers });
  },
);
