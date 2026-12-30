import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type * as t from '@/types';
import { HandOverPanel, ProjectList } from '../Projects';
import '@/locales/i18n';

const server = vi.hoisted(() => ({
  owned: { available: true, projects: [], total: 0 } as t.OwnedProjects,
  people: [] as t.ProjectPerson[],
  handOver: vi.fn(),
}));

vi.mock('@/server', () => ({
  handOverProjectFn: server.handOver,
  ownedProjectsQueryOptions: (id: string) => ({
    queryKey: ['ownedProjects', id],
    queryFn: async () => server.owned,
  }),
  projectPeopleQueryOptions: (id: string) => ({
    queryKey: ['projectPeople', id],
    queryFn: async () => server.people,
  }),
}));

const show = (node: ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {node}
    </QueryClientProvider>,
  );

const relaunch: t.OwnedProject = { id: 'p-1', name: 'Relaunch', people: 2, others: 1 };
const notes: t.OwnedProject = { id: 'p-2', name: 'Notes', people: 0, others: 0 };

beforeEach(() => {
  server.owned = { available: true, projects: [relaunch, notes], total: 2 };
  server.people = [
    { id: 'u-eva', name: 'Eva' },
    { id: 'u-milo', name: 'Milo' },
  ];
  server.handOver.mockReset().mockResolvedValue({ ok: true });
});

describe('ProjectList', () => {
  const list = () => {
    const spies = { onHandOver: vi.fn(), onDelete: vi.fn() };
    const view = show(<ProjectList userId="u-olga" {...spies} />);
    return { ...spies, ...view };
  };

  it('offers a hand-over only where there is a member, and deleting everywhere', async () => {
    const { onHandOver, onDelete } = list();
    fireEvent.click(await screen.findByRole('button', { name: 'Hand over Relaunch' }));
    expect(onHandOver).toHaveBeenCalledWith(relaunch);
    expect(screen.getByText('2 people · 1 group or role')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Hand over Notes' })).toBeNull();
    expect(screen.getByText('No members to hand over to')).toBeTruthy();
    expect(screen.getByText('Not shared')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Notes' }));
    expect(onDelete).toHaveBeenCalledWith(notes);
  });

  it('says so on a server that does not have it', async () => {
    server.owned = { available: false, projects: [], total: 0 };
    list();
    expect(await screen.findByText(/doesn't support this yet/)).toBeTruthy();
  });

  it('says when there are none, and when not all are shown', async () => {
    server.owned = { available: true, projects: [], total: 0 };
    list().unmount();
    list();
    expect(await screen.findByText('No projects')).toBeTruthy();
    server.owned = { available: true, projects: [relaunch], total: 300 };
    list();
    expect(await screen.findByText('Showing 1 of 300')).toBeTruthy();
  });
});

describe('HandOverPanel', () => {
  const panel = () => {
    const onDone = vi.fn();
    show(<HandOverPanel project={relaunch} ownerId="u-olga" ownerName="Olga" onDone={onDone} />);
    return onDone;
  };
  const make = () => screen.getByRole('button', { name: 'Make owner' });

  it('hands it to the member that was picked', async () => {
    const onDone = panel();
    const milo = await screen.findByRole('radio', { name: 'Milo' });
    fireEvent.click(make());
    expect(server.handOver).not.toHaveBeenCalled();
    fireEvent.click(milo);
    fireEvent.click(make());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(server.handOver).toHaveBeenCalledWith({ data: { projectId: 'p-1', userId: 'u-milo' } });
  });

  it('keeps the choice as it is while it is saved', async () => {
    let finish: (result: t.HandOverResult) => void = () => {};
    server.handOver.mockReturnValue(
      new Promise<t.HandOverResult>((resolve) => {
        finish = resolve;
      }),
    );
    const onDone = panel();
    fireEvent.click(await screen.findByRole('radio', { name: 'Milo' }));
    fireEvent.click(make());
    await waitFor(() =>
      expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Eva' }).disabled).toBe(true),
    );
    finish({ ok: true });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(server.handOver).toHaveBeenCalledTimes(1);
  });

  it('explains a refusal and forgets it with another choice', async () => {
    server.handOver.mockResolvedValue({ ok: false, code: 'limit' });
    const onDone = panel();
    fireEvent.click(await screen.findByRole('radio', { name: 'Eva' }));
    fireEvent.click(make());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Eva already has as many projects as allowed.');
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Milo' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('says so when nobody is left', async () => {
    server.people = [];
    panel();
    expect(await screen.findByText('No members to hand over to')).toBeTruthy();
  });
});
