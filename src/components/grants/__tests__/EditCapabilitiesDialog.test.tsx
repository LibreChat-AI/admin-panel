import { PrincipalType } from 'librechat-data-provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type * as t from '@/types';
import { EditCapabilitiesDialog } from '../EditCapabilitiesDialog';
import { revokeCapabilityFn } from '@/server';

const readGrants = vi.hoisted(() => vi.fn<() => Promise<Array<{ capability: string }>>>());

vi.mock('@/hooks', () => ({ useLocalize: () => (key: string) => key }));

vi.mock('@/server', () => ({
  principalGrantsQueryOptions: (type: string, id: string) => ({
    queryKey: ['systemGrants', type, id],
    queryFn: readGrants,
  }),
  grantCapabilityFn: vi.fn(),
  revokeCapabilityFn: vi.fn(),
}));

/** The switches, reduced to what is on and one button that turns everything off. */
vi.mock('../CapabilityPanel', () => ({
  CapabilityPanel: ({ capabilities, onChange }: t.CapabilityPanelProps) => {
    const names = Object.keys(capabilities);
    return (
      <>
        <output>{names.filter((name) => capabilities[name]).join(' ')}</output>
        <button
          type="button"
          onClick={() => onChange(Object.fromEntries(names.map((name) => [name, false])))}
        >
          turn all off
        </button>
      </>
    );
  },
}));

function renderDialog() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <EditCapabilitiesDialog
        principalType={PrincipalType.ROLE}
        principalId="OPS"
        principalName="Ops"
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

const revoked = () =>
  vi.mocked(revokeCapabilityFn).mock.calls.map(([options]) => options.data.capability);

beforeEach(() => {
  readGrants.mockReset();
  vi.mocked(revokeCapabilityFn).mockReset().mockResolvedValue({ success: true });
});

describe('EditCapabilitiesDialog', () => {
  it('explains a failed read, offers no switches, and loads them on Retry', async () => {
    readGrants.mockRejectedValueOnce(new Error('503'));
    readGrants.mockResolvedValue([{ capability: 'read:users' }]);
    renderDialog();
    expect(await screen.findByText('com_cap_load_error')).toBeInTheDocument();
    expect(screen.queryByText('turn all off')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'com_ui_retry' }));
    expect(await screen.findByText('read:users')).toBeInTheDocument();
    expect(screen.queryByText('com_cap_load_error')).not.toBeInTheDocument();
  });

  it('gives up the capabilities a revoke needs last', async () => {
    readGrants.mockResolvedValue([
      { capability: 'access:admin' },
      { capability: 'manage:roles' },
      { capability: 'read:users' },
      { capability: 'read:usage' },
    ]);
    renderDialog();
    fireEvent.click(await screen.findByText('turn all off'));
    fireEvent.click(await screen.findByRole('button', { name: 'com_ui_save' }));
    await waitFor(() => expect(revokeCapabilityFn).toHaveBeenCalledTimes(4));
    expect(revoked().slice(0, 2).sort()).toEqual(['read:usage', 'read:users']);
    expect(revoked().slice(2)).toEqual(['manage:roles', 'access:admin']);
  });

  it('shows what was saved after part of the save failed', async () => {
    readGrants.mockResolvedValueOnce([{ capability: 'read:users' }, { capability: 'read:usage' }]);
    readGrants.mockResolvedValue([{ capability: 'read:usage' }]);
    vi.mocked(revokeCapabilityFn)
      .mockResolvedValueOnce({ success: true })
      .mockRejectedValueOnce(new Error('boom'));
    renderDialog();
    fireEvent.click(await screen.findByText('turn all off'));
    fireEvent.click(await screen.findByRole('button', { name: 'com_ui_save' }));
    expect(await screen.findByText('read:usage')).toBeInTheDocument();
  });
});
