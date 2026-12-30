import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiFetchMock = vi.fn();

vi.mock('./utils/api', () => ({
  apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init),
  apiErrorBodyMessage: (body: { error?: string }, status: number, fallback: string) =>
    body.error ?? `${fallback}: ${status}`,
  extractApiError: async (response: Response, fallback: string) => {
    throw new Error(`${fallback}: ${response.status}`);
  },
}));

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    validator: () => ({ handler: (fn: (...args: never[]) => unknown) => fn }),
  }),
}));

import {
  deleteProjectFn,
  getOwnedProjectsFn,
  getProjectPeopleFn,
  handOverProjectFn,
} from './projects';

const reply = (status: number, body: object) =>
  apiFetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  apiFetchMock.mockReset();
});

describe('projects of a person', () => {
  it('lists them by owner', async () => {
    const projects = [{ id: 'p-1', name: 'Alpha', people: 1, others: 0 }];
    reply(200, { projects, total: 1, limit: 200, offset: 0 });
    await expect(getOwnedProjectsFn({ data: { userId: 'u 1' } })).resolves.toEqual({
      available: true,
      projects,
      total: 1,
    });
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/api/admin/projects?userId=u+1&limit=200',
      undefined,
    );
  });

  it('knows a server without the route from a failure', async () => {
    reply(404, { message: 'Endpoint not found' });
    await expect(getOwnedProjectsFn({ data: { userId: 'u' } })).resolves.toMatchObject({
      available: false,
    });
    reply(500, {});
    await expect(getOwnedProjectsFn({ data: { userId: 'u' } })).rejects.toThrow('500');
  });

  it('reads who a project can be handed to', async () => {
    reply(200, { people: [{ id: 'u-2', name: 'Milo' }] });
    await expect(getProjectPeopleFn({ data: { projectId: 'p/1' } })).resolves.toEqual([
      { id: 'u-2', name: 'Milo' },
    ]);
    expect(apiFetchMock).toHaveBeenCalledWith('/api/admin/projects/p%2F1/people', undefined);
  });
});

describe('handing over', () => {
  const run = () => handOverProjectFn({ data: { projectId: 'p-1', userId: 'u-2' } });

  it('names the new owner only', async () => {
    reply(200, { projectId: 'p-1', owner: 'u-2' });
    await expect(run()).resolves.toEqual({ ok: true });
    expect(apiFetchMock).toHaveBeenCalledWith('/api/admin/projects/p-1/owner', {
      method: 'POST',
      body: '{"userId":"u-2"}',
    });
  });

  it('answers a refusal and throws a failure', async () => {
    reply(409, { code: 'limit', error: 'x' });
    await expect(run()).resolves.toEqual({ ok: false, code: 'limit' });
    reply(500, { error: 'Broken' });
    await expect(run()).rejects.toThrow('Broken');
  });

  it('deletes through the existing route', async () => {
    reply(200, {});
    await expect(deleteProjectFn({ data: { projectId: 'p-1' } })).resolves.toBeUndefined();
    expect(apiFetchMock).toHaveBeenCalledWith('/api/projects/p-1', { method: 'DELETE' });
  });
});
