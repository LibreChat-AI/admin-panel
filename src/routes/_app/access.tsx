import { createFileRoute, useNavigate } from '@tanstack/react-router';
import type * as t from '@/types';
import { AccessDenied, PermissionsUnavailable } from '@/components/shared';
import { AccessPage } from '@/components/access';
import { MANAGE_PROJECTS_CAPABILITY, SystemCapabilities } from '@/constants';
import { useCapabilities } from '@/hooks';

interface AccessSearch {
  tab?: string;
}

function isValidTab(value?: string): value is t.AccessTab {
  return value === 'groups' || value === 'roles' || value === 'projects';
}

export const Route = createFileRoute('/_app/access')({
  validateSearch: (search: Record<string, unknown>): AccessSearch => ({
    tab: typeof search.tab === 'string' ? search.tab : undefined,
  }),
  component: AccessRoute,
});

function AccessRoute() {
  const { tab } = Route.useSearch();
  const { hasCapability, isLoading, isError } = useCapabilities();
  const navigate = useNavigate({ from: '/access' });

  if (isLoading) return null;
  if (isError) return <PermissionsUnavailable />;

  const canReadRoles = hasCapability(SystemCapabilities.READ_ROLES);
  const canReadGroups = hasCapability(SystemCapabilities.READ_GROUPS);

  /** People are searched for to see their projects. */
  const canManageProjects =
    hasCapability(MANAGE_PROJECTS_CAPABILITY) && hasCapability(SystemCapabilities.READ_USERS);

  const allowed: Record<t.AccessTab, boolean> = {
    roles: canReadRoles,
    groups: canReadGroups,
    projects: canManageProjects,
  };
  const order: t.AccessTab[] = ['roles', 'groups', 'projects'];
  const defaultTab = order.find((value) => allowed[value]);
  if (!defaultTab) {
    return <AccessDenied />;
  }
  const activeTab = isValidTab(tab) && allowed[tab] ? tab : defaultTab;

  const handleTabChange = (value: string) => {
    if (isValidTab(value)) {
      navigate({ search: { tab: value } });
    }
  };

  return (
    <AccessPage
      activeTab={activeTab}
      onTabChange={handleTabChange}
      canReadRoles={canReadRoles}
      canReadGroups={canReadGroups}
      canManageProjects={canManageProjects}
    />
  );
}
