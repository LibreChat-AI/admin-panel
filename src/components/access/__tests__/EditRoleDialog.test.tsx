import { PrincipalType } from 'librechat-data-provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type * as t from '@/types';
import { DIALOG_CLOSERS, expectFocusBack, openFrom, renderWithOpener } from '@/test/focus';
import {
  addRoleMemberFn,
  removeRoleMemberFn,
  updateRoleFn,
  updateRolePermissionsFn,
} from '@/server';
import {
  BUNDLED_CONFIG_CONTRACT,
  BUNDLED_CONFIG_FEATURES,
  BUNDLED_CONFIG_RULES,
} from '@/constants';
import { ConfigContractContext } from '@/contexts/ContractContext';
import { EditRoleDialog } from '../EditRoleDialog';

const state = vi.hoisted(() => ({
  features: {} as Record<string, boolean>,
  scopes: [] as Array<Pick<t.ConfigScope, 'principalType' | 'principalId'>>,
  members: [] as Array<{ userId: string; name: string; email: string }>,
  permissions: {} as Record<string, Record<string, boolean>>,
  read: async (): Promise<object> => ({}),
  found: { id: 'u2', name: 'Joe', email: 'joe@example.com' },
}));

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
    useConfigFeatures: () => state.features,
    useRefreshScopes,
    useReturnFocus,
    useAddedPermissions,
    useSharesWithGroups,
  };
});

vi.mock('@/server', () => ({
  MEMBERS_PAGE_SIZE: 20,
  roleQueryOptions: (name: string) => ({
    queryKey: ['role', name],
    queryFn: () => state.read(),
  }),
  roleMembersQueryOptions: (id: string, page: number) => ({
    queryKey: ['roleMembers', id, page],
    queryFn: async () => ({ members: state.members, total: state.members.length }),
  }),
  availableScopesOptions: {
    queryKey: ['availableScopes'],
    queryFn: async () => state.scopes,
  },
  updateRoleFn: vi.fn(),
  addRoleMemberFn: vi.fn(),
  removeRoleMemberFn: vi.fn(),
  updateRolePermissionsFn: vi.fn(),
}));

/** The user search, reduced to its one result. */
vi.mock('@/components/shared', async (importActual) => ({
  ...(await importActual<typeof import('@/components/shared')>()),
  UserSearchInline: ({ onAdd }: t.UserSearchInlineProps) => (
    <button type="button" onClick={() => onAdd(state.found)}>
      found user
    </button>
  ),
}));

/** jsdom has no ResizeObserver; the permission switches inside a form measure themselves with one. */
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const role: t.Role = {
  id: 'r1',
  name: 'EDITORS',
  description: '',
  isSystemRole: false,
  isActive: true,
  userCount: 0,
  permissions: {},
} as t.Role;

function renderDialog(): QueryClient {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <EditRoleDialog role={role} canManage onClose={vi.fn()} />
    </QueryClientProvider>,
  );
  return queryClient;
}

async function rename(name: string) {
  const input = await screen.findByLabelText('com_access_col_name');
  fireEvent.change(input, { target: { value: name } });
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  state.features = { ...BUNDLED_CONFIG_FEATURES };
  state.scopes = [{ principalType: PrincipalType.ROLE, principalId: 'EDITORS' }];
  state.members = [];
  state.permissions = {};
  state.read = async () => ({ ...role, permissions: state.permissions });
});

describe('EditRoleDialog rename note', () => {
  it('warns that the profile stays under the old name on a server that does not move it', async () => {
    renderDialog();
    await rename('WRITERS');
    expect(
      await screen.findByText('com_access_rename_profile_warning(EDITORS)'),
    ).toBeInTheDocument();
  });

  it('says the profile moves with the role when the server moves it', async () => {
    state.features = { ...BUNDLED_CONFIG_FEATURES, roleRenameMovesProfile: true };
    renderDialog();
    await rename('WRITERS');
    expect(await screen.findByText('com_access_rename_profile_moves')).toBeInTheDocument();
    expect(screen.queryByText(/com_access_rename_profile_warning/)).not.toBeInTheDocument();
  });

  it('says nothing once the name is back to the current one', async () => {
    renderDialog();
    await rename('WRITERS');
    expect(await screen.findByText(/com_access_rename_profile_warning/)).toBeInTheDocument();
    await rename('EDITORS');
    expect(screen.queryByText(/com_access_rename_profile/)).not.toBeInTheDocument();
  });

  it('says nothing for a role without a profile', async () => {
    state.scopes = [{ principalType: PrincipalType.GROUP, principalId: 'EDITORS' }];
    renderDialog();
    await rename('WRITERS');
    await act(async () => {});
    expect(screen.queryByText(/com_access_rename_profile/)).not.toBeInTheDocument();
  });
});

describe('EditRoleDialog save', () => {
  it("refreshes the profiles and every server-resolved read, since a user's role resolves their config", async () => {
    vi.mocked(updateRoleFn).mockResolvedValue({ role: { ...role, name: 'WRITERS' } });
    const queryClient = renderDialog();
    queryClient.setQueryData(['configPreview', 'user', 'u1'], { ok: true });
    queryClient.setQueryData(['configCatalog', 'role', 'EDITORS'], {});
    queryClient.setQueryData(['envStatus'], {});
    await rename('WRITERS');
    fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
    await waitFor(() =>
      expect(queryClient.getQueryState(['configPreview', 'user', 'u1'])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['configCatalog', 'role', 'EDITORS'])?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(['envStatus'])?.isInvalidated).toBe(true);
  });

  it('refreshes the server-resolved reads when part of the save fails after other parts landed', async () => {
    state.members = [{ userId: 'u1', name: 'Jane', email: 'jane@example.com' }];
    vi.mocked(updateRoleFn).mockResolvedValue({ role });
    vi.mocked(removeRoleMemberFn).mockRejectedValue(new Error('boom'));
    const queryClient = renderDialog();
    queryClient.setQueryData(['configPreview', 'user', 'u1'], { ok: true });
    queryClient.setQueryData(['envStatus'], {});
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'com_access_tab_members' }));
    fireEvent.click(await screen.findByLabelText('com_access_remove_member Jane'));
    fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
    await waitFor(() => expect(removeRoleMemberFn).toHaveBeenCalled());
    await waitFor(() =>
      expect(queryClient.getQueryState(['configPreview', 'user', 'u1'])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['envStatus'])?.isInvalidated).toBe(true);
  });
});

describe('EditRoleDialog permissions', () => {
  const BOOKMARKS = 'com_perm_type_BOOKMARKS';
  const WEB_SEARCH = 'com_perm_type_WEB_SEARCH';

  /** The dialog over a role read earlier, whose newer permissions then arrive. */
  async function openWithEarlierRead(earlier: Record<string, Record<string, boolean>>) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['role', role.id], { ...role, permissions: earlier });
    render(
      <QueryClientProvider client={queryClient}>
        <EditRoleDialog role={role} canManage onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'com_access_tab_permissions' }));
    await waitFor(() =>
      expect(queryClient.getQueryData<t.Role>(['role', role.id])?.permissions).toEqual(
        state.permissions,
      ),
    );
  }

  const isOn = (name: string) => screen.getByRole('switch', { name }).getAttribute('aria-checked');

  beforeEach(() => {
    vi.mocked(updateRoleFn).mockReset().mockResolvedValue({ role });
    vi.mocked(updateRolePermissionsFn).mockReset().mockResolvedValue({ role });
    state.permissions = { BOOKMARKS: { USE: false }, WEB_SEARCH: { USE: false } };
  });

  it('saves only the permission the admin changed, not the ones another admin did', async () => {
    await openWithEarlierRead({ BOOKMARKS: { USE: true }, WEB_SEARCH: { USE: false } });
    await waitFor(() => expect(isOn(BOOKMARKS)).toBe('false'));
    fireEvent.click(screen.getByRole('switch', { name: WEB_SEARCH }));
    fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
    await waitFor(() =>
      expect(updateRolePermissionsFn).toHaveBeenCalledWith({
        data: { id: role.id, permissions: { WEB_SEARCH: { USE: true } } },
      }),
    );
  });

  it('leaves the permissions out of a save that only changes the details', async () => {
    await openWithEarlierRead({ BOOKMARKS: { USE: true }, WEB_SEARCH: { USE: false } });
    fireEvent.change(screen.getByLabelText('com_config_field_description'), {
      target: { value: 'note' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
    await waitFor(() => expect(updateRoleFn).toHaveBeenCalled());
    await act(async () => {});
    expect(updateRolePermissionsFn).not.toHaveBeenCalled();
  });

  it('has nothing to save once a changed permission is changed back', async () => {
    await openWithEarlierRead(state.permissions);
    fireEvent.click(screen.getByRole('switch', { name: WEB_SEARCH }));
    expect(isOn(WEB_SEARCH)).toBe('true');
    expect(screen.getByRole('button', { name: 'com_ui_save' })).toBeEnabled();
    fireEvent.click(screen.getByRole('switch', { name: WEB_SEARCH }));
    expect(screen.getByRole('button', { name: 'com_ui_save' })).toBeDisabled();
  });
});

describe('EditRoleDialog retry', () => {
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
  const saveSettled = () =>
    waitFor(() => expect(screen.getByRole('button', { name: 'com_ui_cancel' })).toBeEnabled());

  beforeEach(() => {
    for (const fn of [updateRoleFn, updateRolePermissionsFn, addRoleMemberFn, removeRoleMemberFn]) {
      vi.mocked(fn).mockReset();
    }
    state.members = [{ userId: 'u1', name: 'Jane', email: 'jane@example.com' }];
  });

  it('continues a renamed role under its new id, sending only what is left', async () => {
    vi.mocked(updateRoleFn).mockResolvedValue({
      role: { ...role, id: 'WRITERS', name: 'WRITERS' },
    });
    vi.mocked(removeRoleMemberFn).mockResolvedValue({ success: true });
    vi.mocked(addRoleMemberFn)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue({ success: true });
    renderDialog();
    await rename('WRITERS');
    fireEvent.click(await screen.findByLabelText('com_access_remove_member Jane'));
    fireEvent.click(screen.getByText('found user'));
    save();
    await waitFor(() => expect(addRoleMemberFn).toHaveBeenCalledTimes(1));
    await saveSettled();

    save();
    await waitFor(() => expect(addRoleMemberFn).toHaveBeenCalledTimes(2));
    expect(addRoleMemberFn).toHaveBeenLastCalledWith({ data: { roleId: 'WRITERS', userId: 'u2' } });
    expect(updateRoleFn).toHaveBeenCalledTimes(1);
    expect(removeRoleMemberFn).toHaveBeenCalledTimes(1);
  });

  it('keeps failed permission changes while the renamed role is still loading', async () => {
    state.permissions = { WEB_SEARCH: { USE: false } };
    vi.mocked(updateRoleFn).mockImplementation(async () => {
      state.read = () => new Promise(() => {});
      return { role: { ...role, id: 'WRITERS', name: 'WRITERS' } };
    });
    vi.mocked(updateRolePermissionsFn).mockRejectedValue(new Error('boom'));
    renderDialog();
    await rename('WRITERS');
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'com_access_tab_permissions' }));
    fireEvent.click(await screen.findByRole('switch', { name: 'com_perm_type_WEB_SEARCH' }));
    save();
    await waitFor(() => expect(updateRolePermissionsFn).toHaveBeenCalledTimes(1));
    await saveSettled();

    save();
    await waitFor(() => expect(updateRolePermissionsFn).toHaveBeenCalledTimes(2));
    expect(updateRolePermissionsFn).toHaveBeenLastCalledWith({
      data: { id: 'WRITERS', permissions: { WEB_SEARCH: { USE: true } } },
    });
  });

  it('keeps a removal staged while the save is running', async () => {
    let refuse: (error: Error) => void = () => {};
    vi.mocked(addRoleMemberFn).mockReturnValue(
      new Promise((_, reject) => {
        refuse = reject;
      }),
    );
    renderDialog();
    const remove = await screen.findByLabelText('com_access_remove_member Jane');
    fireEvent.click(screen.getByText('found user'));
    save();
    await waitFor(() => expect(addRoleMemberFn).toHaveBeenCalledTimes(1));
    fireEvent.click(remove);
    refuse(new Error('boom'));
    await saveSettled();
    expect(screen.getByText('com_access_pending_removals(1)')).toBeInTheDocument();
    expect(screen.getByText('com_access_pending_additions(1)')).toBeInTheDocument();
  });

  it('does not send saved permissions again', async () => {
    state.permissions = { WEB_SEARCH: { USE: false } };
    vi.mocked(updateRolePermissionsFn).mockImplementation(async () => {
      state.permissions = { WEB_SEARCH: { USE: true } };
      return { role: { ...role, permissions: state.permissions } as t.Role };
    });
    vi.mocked(addRoleMemberFn).mockRejectedValue(new Error('boom'));
    renderDialog();
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'com_access_tab_permissions' }));
    fireEvent.click(await screen.findByRole('switch', { name: 'com_perm_type_WEB_SEARCH' }));
    fireEvent.click(screen.getByText('found user'));
    save();
    await waitFor(() => expect(addRoleMemberFn).toHaveBeenCalledTimes(1));
    await saveSettled();

    save();
    await waitFor(() => expect(addRoleMemberFn).toHaveBeenCalledTimes(2));
    expect(updateRolePermissionsFn).toHaveBeenCalledTimes(1);
  });
});

describe('EditRoleDialog member staging', () => {
  beforeEach(() => {
    vi.mocked(addRoleMemberFn).mockReset().mockResolvedValue({ success: true });
    vi.mocked(removeRoleMemberFn).mockReset().mockResolvedValue({ success: true });
    state.members = [{ userId: 'u2', name: 'Joe', email: 'joe@example.com' }];
  });

  it('keeps a member staged for removal who is added again', async () => {
    renderDialog();
    fireEvent.click(await screen.findByLabelText('com_access_remove_member Joe'));
    expect(screen.getByRole('button', { name: 'com_ui_save' })).toBeEnabled();
    fireEvent.click(screen.getByText('found user'));
    expect(screen.getByRole('button', { name: 'com_ui_save' })).toBeDisabled();
  });

  it('removes a member who was staged as an addition before', async () => {
    renderDialog();
    const remove = await screen.findByLabelText('com_access_remove_member Joe');
    fireEvent.click(screen.getByText('found user'));
    fireEvent.click(remove);
    fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
    await waitFor(() => expect(removeRoleMemberFn).toHaveBeenCalledTimes(1));
    expect(addRoleMemberFn).not.toHaveBeenCalled();
  });
});

describe('EditRoleDialog sharing with groups', () => {
  const SHARE = 'com_perm_type_AGENTS: com_perm_SHARE';
  const SHARE_GROUPS = 'com_perm_type_AGENTS: com_perm_SHARE_GROUPS';

  /** The Agents and Shared links permissions, on a server that reports these permission sub-keys. */
  async function openSharing(permissionSubKeys: string[]) {
    const contract: t.ConfigContract = {
      ...BUNDLED_CONFIG_CONTRACT,
      source: 'server',
      rules: {
        ...BUNDLED_CONFIG_RULES,
        interface: { ...BUNDLED_CONFIG_RULES.interface, permissionSubKeys },
      },
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ConfigContractContext.Provider value={contract}>
          <EditRoleDialog role={role} canManage onClose={vi.fn()} />
        </ConfigContractContext.Provider>
      </QueryClientProvider>,
    );
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'com_access_tab_permissions' }));
    fireEvent.click(await screen.findByRole('button', { name: /^com_perm_type_AGENTS/ }));
    fireEvent.click(screen.getByRole('button', { name: /^com_perm_type_SHARED_LINKS/ }));
  }

  async function expectSaved(permissions: t.PermissionChanges) {
    fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
    await waitFor(() =>
      expect(updateRolePermissionsFn).toHaveBeenCalledWith({ data: { id: role.id, permissions } }),
    );
  }

  beforeEach(() => {
    vi.mocked(updateRolePermissionsFn).mockReset().mockResolvedValue({ role });
  });

  it('sends the shown value along when Share changes', async () => {
    await openSharing(['share', 'shareGroups']);
    fireEvent.click(screen.getByRole('switch', { name: SHARE }));
    expect(screen.getByRole('switch', { name: SHARE_GROUPS })).not.toBeChecked();
    await expectSaved({ AGENTS: { SHARE: true, SHARE_GROUPS: false } });
  });

  it('shows what a role stored without the flag takes from Share, where the flag exists', async () => {
    state.permissions = { AGENTS: { SHARE: true }, SHARED_LINKS: { SHARE: true } };
    await openSharing(['share', 'shareGroups']);
    expect(screen.getAllByRole('switch', { name: /com_perm_SHARE_GROUPS/ })).toHaveLength(1);
    expect(screen.getByRole('switch', { name: SHARE_GROUPS })).toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: SHARE_GROUPS }));
    await expectSaved({ AGENTS: { SHARE_GROUPS: false } });
  });

  it('leaves the flag out on a server that does not have it', async () => {
    await openSharing(['share']);
    fireEvent.click(screen.getByRole('switch', { name: SHARE }));
    expect(screen.queryByRole('switch', { name: SHARE_GROUPS })).not.toBeInTheDocument();
    await expectSaved({ AGENTS: { SHARE: true } });
  });
});

describe('EditRoleDialog rights of newer servers', () => {
  async function openPermissions(permissionFields: string[], permissionSubKeys: string[]) {
    const contract: t.ConfigContract = {
      ...BUNDLED_CONFIG_CONTRACT,
      source: 'server',
      rules: {
        ...BUNDLED_CONFIG_RULES,
        interface: { ...BUNDLED_CONFIG_RULES.interface, permissionFields, permissionSubKeys },
      },
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ConfigContractContext.Provider value={contract}>
          <EditRoleDialog role={role} canManage onClose={vi.fn()} />
        </ConfigContractContext.Provider>
      </QueryClientProvider>,
    );
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'com_access_tab_permissions' }));
    await screen.findByRole('button', { name: /^com_perm_type_AGENTS/ });
  }

  const open = (type: string) =>
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^com_perm_type_${type}`) }));
  const flag = (type: string, name: string) =>
    screen.getByRole('switch', { name: `com_perm_type_${type}: com_perm_${name}` });

  beforeEach(() => {
    state.permissions = {};
    vi.mocked(updateRolePermissionsFn).mockReset().mockResolvedValue({ role });
  });

  it('lists them for a role stored before they existed, as LibreChat applies them', async () => {
    await openPermissions(
      ['artifacts', 'projects', 'agentEvents'],
      ['shareGroups', 'shareChats', 'publish'],
    );
    for (const type of ['ARTIFACTS', 'PROJECTS', 'AGENT_EVENTS', 'MARKETPLACE']) open(type);
    expect(flag('PROJECTS', 'USE')).toBeChecked();
    expect(flag('PROJECTS', 'CREATE')).toBeChecked();
    expect(flag('PROJECTS', 'SHARE_CHATS')).not.toBeChecked();
    expect(flag('ARTIFACTS', 'USE')).not.toBeChecked();
    expect(flag('ARTIFACTS', 'SHARE_GROUPS')).not.toBeChecked();
    expect(flag('AGENT_EVENTS', 'CREATE')).not.toBeChecked();

    fireEvent.click(flag('PROJECTS', 'USE'));
    fireEvent.click(flag('MARKETPLACE', 'PUBLISH'));
    fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
    await waitFor(() =>
      expect(updateRolePermissionsFn).toHaveBeenCalledWith({
        data: {
          id: role.id,
          permissions: { PROJECTS: { USE: false }, MARKETPLACE: { PUBLISH: true } },
        },
      }),
    );
  });

  it('shows the stored value where a role has one', async () => {
    state.permissions = { PROJECTS: { USE: false }, ARTIFACTS: { USE: true } };
    await openPermissions(['artifacts', 'projects'], []);
    open('ARTIFACTS');
    open('PROJECTS');
    expect(flag('ARTIFACTS', 'USE')).toBeChecked();
    expect(flag('PROJECTS', 'USE')).not.toBeChecked();
    expect(flag('PROJECTS', 'CREATE')).toBeChecked();
    expect(screen.queryByRole('switch', { name: /com_perm_SHARE_CHATS/ })).not.toBeInTheDocument();
  });

  it('leaves them out on a server that does not have them', async () => {
    await openPermissions(['agents'], ['share']);
    expect(
      screen.queryByRole('button', { name: /com_perm_type_(ARTIFACTS|PROJECTS|AGENT_EVENTS)/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'com_perm_type_MARKETPLACE' })).toBeVisible();
  });
});

describe('EditRoleDialog focus', () => {
  it.each(DIALOG_CLOSERS)(
    'gives focus back to the role row that opened it on %s',
    async (_, close) => {
      const opener = renderWithOpener((open, onClose) => (
        <EditRoleDialog
          key={open ? role.id : undefined}
          role={open ? role : null}
          canManage
          onClose={onClose}
        />
      ));
      close(await openFrom(opener));
      await expectFocusBack(opener);
    },
  );
});
