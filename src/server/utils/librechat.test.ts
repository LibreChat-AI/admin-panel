import ts from 'typescript';
import { join, relative } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response());
const request = { ip: '10.0.0.1', headers: new Headers() };

vi.mock('@tanstack/react-start', () => ({ createServerOnlyFn: <T>(fn: T) => fn }));
vi.mock('@tanstack/react-start/server', () => ({
  getRequestIP: () => request.ip,
  getRequestHeader: (name: string) => request.headers.get(name) ?? undefined,
}));

import { fetchLibreChat } from './librechat';

const URL = 'http://librechat.test/api/config';

/** The headers LibreChat receives, by lower-case name. */
async function sent(init?: RequestInit): Promise<Record<string, string>> {
  await fetchLibreChat(URL, init);
  const [url, options] = fetchMock.mock.lastCall ?? [];
  expect(url).toBe(URL);
  return Object.fromEntries(new Headers(options?.headers));
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  request.headers = new Headers({ 'X-Forwarded-For': '198.51.100.1, 192.0.2.1' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('fetchLibreChat', () => {
  it.each([undefined, ''])(
    'passes a request on unchanged with the setting at %j',
    async (value) => {
      vi.stubEnv('ADMIN_PANEL_TRUST_PROXY', value);
      const init = { method: 'POST', headers: { Authorization: 'Bearer token' }, body: '{}' };
      await fetchLibreChat(URL, init);
      expect(fetchMock.mock.lastCall?.[1]).toBe(init);
    },
  );

  it.each([
    ['0', '10.0.0.1'],
    ['1', '192.0.2.1'],
  ])('names the visitor once with %s trusted proxies', async (value, visitor) => {
    vi.stubEnv('ADMIN_PANEL_TRUST_PROXY', value);
    expect(await sent()).toEqual({ 'x-forwarded-for': visitor });
  });

  it('keeps the request and replaces an address the caller set', async () => {
    vi.stubEnv('ADMIN_PANEL_TRUST_PROXY', '1');
    const headers = { 'x-forwarded-for': '203.0.113.9', Authorization: 'Bearer token' };
    expect(await sent({ method: 'POST', headers, body: '{}' })).toEqual({
      authorization: 'Bearer token',
      'x-forwarded-for': '192.0.2.1',
    });
    expect(fetchMock.mock.lastCall?.[1]).toMatchObject({ method: 'POST', body: '{}' });
  });

  it('sends no address when the entry is not one', async () => {
    vi.stubEnv('ADMIN_PANEL_TRUST_PROXY', '1');
    request.headers = new Headers({ 'X-Forwarded-For': 'unknown' });
    expect(await sent({ headers: { Accept: '*/*' } })).toEqual({ accept: '*/*' });
  });

  it('refuses a setting that is not a number', () => {
    vi.stubEnv('ADMIN_PANEL_TRUST_PROXY', 'true');
    expect(() => fetchLibreChat(URL)).toThrow(/ADMIN_PANEL_TRUST_PROXY/);
  });
});

const SRC = join(process.cwd(), 'src');
const OTHER_CLIENTS = /^(node:)?https?$|^(axios|undici|ky|got|node-fetch)$/;

/** Whether an identifier only names a field: `{ fetch: true }`, `entry.fetch`. */
function isFieldName(name: ts.Identifier): boolean {
  const { parent } = name;
  if (ts.isPropertyAssignment(parent)) return parent.name === name;
  if (!ts.isPropertyAccessExpression(parent) || parent.name !== name) return false;
  return !['globalThis', 'window', 'Bun'].includes(parent.expression.getText());
}

/** Where the sources use `fetch` itself or another HTTP client, and where they use `fetchLibreChat`. */
function findCalls() {
  const direct: string[] = [];
  const librechat: Record<string, number> = {};
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !/^test[\\/]/.test(file),
  );
  for (const file of files) {
    const path = join(SRC, file);
    const name = relative(SRC, path).replaceAll('\\', '/');
    const source = ts.createSourceFile(
      path,
      readFileSync(path, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && node.text === 'fetch' && !isFieldName(node)) {
        direct.push(name);
      }
      if (
        ts.isStringLiteral(node) &&
        OTHER_CLIENTS.test(node.text) &&
        ts.isImportDeclaration(node.parent)
      ) {
        direct.push(name);
      }
      if (ts.isCallExpression(node) && node.expression.getText() === 'fetchLibreChat') {
        librechat[name] = (librechat[name] ?? 0) + 1;
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { direct: [...new Set(direct)].sort(), librechat };
}

/** A new call to LibreChat goes through `fetchLibreChat` (or `apiFetch`, which does) and is added here. */
it('is the only way the server reaches LibreChat', () => {
  expect(findCalls()).toEqual({
    direct: ['server/utils/librechat.ts', 'utils/session.ts'],
    librechat: { 'server/auth.ts': 9, 'server/utils/api.ts': 2, 'server/utils/refresh.ts': 2 },
  });
});
