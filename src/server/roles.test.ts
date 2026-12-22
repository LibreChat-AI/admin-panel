import { describe, expect, it, vi } from 'vitest';

const apiFetchMock = vi.fn();

vi.mock('./utils/api', async (importActual) => ({
  ...(await importActual<typeof import('./utils/api')>()),
  apiFetch: () => apiFetchMock(),
}));

vi.mock('@tanstack/react-start', () => ({
  createServerOnlyFn: (fn: (...args: never[]) => unknown) => fn,
  createServerFn: () => ({
    handler: (fn: (...args: never[]) => unknown) => fn,
    validator: () => ({ handler: (fn: (...args: never[]) => unknown) => fn }),
  }),
}));

import { removeRoleMemberFn } from './roles';

const remove = () => removeRoleMemberFn({ data: { roleId: 'EDITORS', userId: 'u1' } });

describe('removeRoleMemberFn', () => {
  it('succeeds when the user no longer holds the role', async () => {
    apiFetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'User is not a member of this role' }), { status: 400 }),
    );
    await expect(remove()).resolves.toEqual({ success: true });
  });

  it("fails with the server's message on any other refusal", async () => {
    apiFetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Cannot remove the last admin user' }), { status: 400 }),
    );
    await expect(remove()).rejects.toThrow('Cannot remove the last admin user');
  });
});
