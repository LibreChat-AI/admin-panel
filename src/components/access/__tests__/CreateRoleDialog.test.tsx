import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminUserSearchResult } from '@librechat/data-schemas';
import type * as t from '@/types';
import { DIALOG_CLOSERS, expectFocusBack, openFrom, renderWithOpener } from '@/test/focus';
import { addRoleMemberFn, createRoleFn, updateRolePermissionsFn } from '@/server';
import { BUNDLED_CONFIG_CONTRACT, BUNDLED_CONFIG_RULES } from '@/constants';
import { ConfigContractContext } from '@/contexts/ContractContext';
import '@/test/page';
import { CreateRoleDialog } from '../CreateRoleDialog';

const USERS: AdminUserSearchResult[] = [
  { id: 'u1', name: 'Jane', email: 'jane@example.com' },
  { id: 'u2', name: 'Raj', email: 'raj@example.com' },
];

const role = {
  id: 'r1',
  name: 'WRITERS',
  description: '',
  isSystemRole: false,
  isActive: true,
  userCount: 0,
  permissions: {},
} as t.Role;

vi.mock('@/hooks', async () => {
  const { useRefreshScopes } =
    await vi.importActual<typeof import('@/hooks/config/scope')>('@/hooks/config/scope');
  const { useReturnFocus } =
    await vi.importActual<typeof import('@/hooks/dialogs')>('@/hooks/dialogs');
  const { useAddedPermissions, useSharesWithGroups } =
    await vi.importActual<typeof import('@/hooks/config/contract')>('@/hooks/config/contract');
  return {
    useLocalize: () => (key: string, options?: Record<string, string | number>) =>
      options ? `${key}(${Object.values(options).join(',')})` : key,
    useRefreshScopes,
    useReturnFocus,
    useAddedPermissions,
    useSharesWithGroups,
  };
});

vi.mock('@/components/shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/shared')>()),
  UserSearchInline: ({ onAdd }: t.UserSearchInlineProps) => (
    <button type="button" onClick={() => USERS.forEach(onAdd)}>
      add-users
    </button>
  ),
}));

vi.mock('@/server', () => ({
  availableScopesOptions: { queryKey: ['availableScopes'], queryFn: async () => [] },
  createRoleFn: vi.fn(),
  updateRoleFn: vi.fn(),
  addRoleMemberFn: vi.fn(),
  updateRolePermissionsFn: vi.fn(),
}));

describe('CreateRoleDialog save', () => {
  it('refreshes the server-resolved reads when a later member addition fails', async () => {
    vi.mocked(createRoleFn).mockResolvedValue({ role });
    vi.mocked(updateRolePermissionsFn).mockResolvedValue({ role });
    vi.mocked(addRoleMemberFn)
      .mockResolvedValueOnce({ success: true })
      .mockRejectedValueOnce(new Error('boom'));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <CreateRoleDialog open onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    queryClient.setQueryData(['configPreview', 'user', 'u1'], { ok: true });
    queryClient.setQueryData(['roles', 'all'], []);
    fireEvent.change(await screen.findByLabelText('com_access_col_name'), {
      target: { value: 'WRITERS' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'add-users' }));
    fireEvent.click(screen.getByRole('button', { name: 'com_access_create_role' }));
    await waitFor(() => expect(addRoleMemberFn).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(queryClient.getQueryState(['configPreview', 'user', 'u1'])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['roles', 'all'])?.isInvalidated).toBe(true);
  });
});

const turnOnAgentShare = () => {
  fireEvent.click(screen.getByRole('button', { name: /com_perm_type_AGENTS/ }));
  fireEvent.click(
    screen.getByRole('switch', { name: 'com_perm_type_AGENTS: com_perm_SHARE', hidden: true }),
  );
};

/** As LibreChat does: a sharing scope whose lookup is sent as off is refused. */
const savePermissions = async ({
  data,
}: {
  data: { permissions: t.PermissionChanges };
}): Promise<{ role: t.Role }> => {
  const { AGENTS, PEOPLE_PICKER } = data.permissions;
  if (AGENTS?.SHARE && PEOPLE_PICKER?.VIEW_USERS === false) throw new Error('lookup required');
  return { role };
};

/** A server that has a permission of its own for sharing with groups and roles. */
const SPLIT_SHARING: t.ConfigContract = {
  ...BUNDLED_CONFIG_CONTRACT,
  source: 'server',
  rules: {
    ...BUNDLED_CONFIG_RULES,
    interface: {
      ...BUNDLED_CONFIG_RULES.interface,
      permissionSubKeys: ['share', 'shareGroups'],
    },
  },
};

async function renderCreate(onClose: () => void, contract = BUNDLED_CONFIG_CONTRACT) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfigContractContext.Provider value={contract}>
        <CreateRoleDialog open onClose={onClose} />
      </ConfigContractContext.Provider>
    </QueryClientProvider>,
  );
  fireEvent.change(await screen.findByLabelText('com_access_col_name'), {
    target: { value: 'WRITERS' },
  });
}

describe('CreateRoleDialog permissions', () => {
  it('creates a role that shares, without refusing the lookup it needs', async () => {
    vi.mocked(createRoleFn).mockResolvedValue({ role });
    vi.mocked(updateRolePermissionsFn).mockImplementation(savePermissions);
    const onClose = vi.fn();
    await renderCreate(onClose);
    turnOnAgentShare();
    fireEvent.click(screen.getByRole('button', { name: 'com_access_create_role' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('creates a role that shares with people only, naming no lookup', async () => {
    vi.mocked(createRoleFn).mockResolvedValue({ role });
    vi.mocked(updateRolePermissionsFn).mockReset().mockImplementation(savePermissions);
    const onClose = vi.fn();
    await renderCreate(onClose, SPLIT_SHARING);
    turnOnAgentShare();
    fireEvent.click(screen.getByRole('button', { name: 'com_access_create_role' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [{ data }] = vi.mocked(updateRolePermissionsFn).mock.calls[0];
    expect(data.permissions.AGENTS).toMatchObject({ SHARE: true, SHARE_GROUPS: false });
    expect(data.permissions).not.toHaveProperty('PEOPLE_PICKER');
  });

  it('sends the rights only a newer server has, off unless chosen', async () => {
    vi.mocked(createRoleFn).mockResolvedValue({ role });
    vi.mocked(updateRolePermissionsFn).mockReset().mockImplementation(savePermissions);
    const onClose = vi.fn();
    await renderCreate(onClose, {
      ...SPLIT_SHARING,
      rules: {
        ...SPLIT_SHARING.rules,
        interface: {
          ...SPLIT_SHARING.rules.interface,
          permissionFields: ['projects'],
          permissionSubKeys: ['shareGroups', 'shareChats'],
        },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /com_perm_type_PROJECTS/ }));
    fireEvent.click(
      screen.getByRole('switch', { name: 'com_perm_type_PROJECTS: com_perm_USE', hidden: true }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'com_access_create_role' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [{ data }] = vi.mocked(updateRolePermissionsFn).mock.calls[0];
    expect(data.permissions.PROJECTS).toEqual({
      USE: true,
      CREATE: false,
      SHARE: false,
      SHARE_GROUPS: false,
      SHARE_PUBLIC: false,
      SHARE_CHATS: false,
    });
    expect(data.permissions).not.toHaveProperty('ARTIFACTS');
    expect(data.permissions.MARKETPLACE).toEqual({ USE: false });
  });

  it('finishes a role whose permissions failed without creating it again', async () => {
    vi.mocked(createRoleFn)
      .mockReset()
      .mockResolvedValueOnce({ role })
      .mockRejectedValue(new Error('Role "WRITERS" already exists'));
    vi.mocked(updateRolePermissionsFn)
      .mockReset()
      .mockRejectedValueOnce(new Error('boom'))
      .mockImplementation(savePermissions);
    const onClose = vi.fn();
    await renderCreate(onClose);
    fireEvent.click(screen.getByRole('button', { name: 'com_access_create_role' }));
    fireEvent.click(await screen.findByRole('button', { name: 'com_ui_save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe('CreateRoleDialog focus', () => {
  it.each(DIALOG_CLOSERS)(
    'gives focus back to the button that opened it on %s',
    async (_, close) => {
      const opener = renderWithOpener((open, onClose) => (
        <CreateRoleDialog open={open} onClose={onClose} />
      ));
      close(await openFrom(opener));
      await expectFocusBack(opener);
    },
  );
});
