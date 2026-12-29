import { PermissionTypes, Permissions } from 'librechat-data-provider';
import type * as t from '@/types';

/** The flag for sharing with groups and roles; the published librechat-data-provider lacks it. */
export const SHARE_GROUPS = 'SHARE_GROUPS';

/** Flags only newer LibreChat servers have, by the `interface` sub-key such a server reports them under. */
export const ADDED_FLAG_KEYS: Readonly<Record<string, string>> = {
  [SHARE_GROUPS]: 'shareGroups',
  SHARE_CHATS: 'shareChats',
  PUBLISH: 'publish',
};

/** The `interface` field a server that has an added permission type reports it under. */
export const ADDED_TYPE_FIELDS: Readonly<Record<t.AddedPermissionType, string>> = {
  ARTIFACTS: 'artifacts',
  PROJECTS: 'projects',
  AGENT_EVENTS: 'agentEvents',
};

/** The flags of each permission type in display order, with the ones only newer servers have. */
export const PERMISSION_TYPE_SCHEMA: Record<t.RolePermissionType, string[]> = {
  [PermissionTypes.BOOKMARKS]: [Permissions.USE],
  [PermissionTypes.PROMPTS]: [
    Permissions.USE,
    Permissions.CREATE,
    Permissions.SHARE,
    SHARE_GROUPS,
    Permissions.SHARE_PUBLIC,
  ],
  [PermissionTypes.AGENTS]: [
    Permissions.USE,
    Permissions.CREATE,
    Permissions.SHARE,
    SHARE_GROUPS,
    Permissions.SHARE_PUBLIC,
  ],
  [PermissionTypes.MEMORIES]: [
    Permissions.USE,
    Permissions.CREATE,
    Permissions.UPDATE,
    Permissions.READ,
    Permissions.OPT_OUT,
  ],
  [PermissionTypes.MULTI_CONVO]: [Permissions.USE],
  [PermissionTypes.TEMPORARY_CHAT]: [Permissions.USE],
  [PermissionTypes.RUN_CODE]: [Permissions.USE],
  [PermissionTypes.WEB_SEARCH]: [Permissions.USE],
  [PermissionTypes.PEOPLE_PICKER]: [
    Permissions.VIEW_USERS,
    Permissions.VIEW_GROUPS,
    Permissions.VIEW_ROLES,
  ],
  [PermissionTypes.MARKETPLACE]: [Permissions.USE, 'PUBLISH'],
  [PermissionTypes.FILE_SEARCH]: [Permissions.USE],
  [PermissionTypes.FILE_CITATIONS]: [Permissions.USE],
  [PermissionTypes.MCP_SERVERS]: [
    Permissions.USE,
    Permissions.CREATE,
    Permissions.SHARE,
    SHARE_GROUPS,
    Permissions.SHARE_PUBLIC,
    Permissions.CONFIGURE_OBO,
  ],
  [PermissionTypes.REMOTE_AGENTS]: [
    Permissions.USE,
    Permissions.CREATE,
    Permissions.SHARE,
    SHARE_GROUPS,
    Permissions.SHARE_PUBLIC,
  ],
  [PermissionTypes.SKILLS]: [
    Permissions.USE,
    Permissions.CREATE,
    Permissions.SHARE,
    SHARE_GROUPS,
    Permissions.SHARE_PUBLIC,
  ],
  [PermissionTypes.SHARED_LINKS]: [Permissions.CREATE, Permissions.SHARE, Permissions.SHARE_PUBLIC],
  [PermissionTypes.SCHEDULES]: [Permissions.USE, Permissions.CREATE],
  ARTIFACTS: [
    Permissions.USE,
    Permissions.CREATE,
    Permissions.SHARE,
    SHARE_GROUPS,
    Permissions.SHARE_PUBLIC,
  ],
  PROJECTS: [
    Permissions.USE,
    Permissions.CREATE,
    Permissions.SHARE,
    SHARE_GROUPS,
    Permissions.SHARE_PUBLIC,
    'SHARE_CHATS',
  ],
  AGENT_EVENTS: [Permissions.USE, Permissions.CREATE],
};

/** The permission types LibreChat splits sharing for: `SHARE` covers people, `SHARE_GROUPS` groups and roles. */
export const SHARE_GROUPS_TYPES: readonly t.RolePermissionType[] = [
  PermissionTypes.PROMPTS,
  PermissionTypes.AGENTS,
  PermissionTypes.MCP_SERVERS,
  PermissionTypes.REMOTE_AGENTS,
  PermissionTypes.SKILLS,
  'ARTIFACTS',
  'PROJECTS',
];

/** The permissions every server has, all off; `addedPermissions` lists the ones newer servers add. */
export function defaultPermissions(): t.RolePermissions {
  const perms = {} as t.RolePermissions;
  for (const type of Object.values(PermissionTypes)) {
    const section: Record<string, boolean> = {};
    for (const p of PERMISSION_TYPE_SCHEMA[type]) {
      if (!(p in ADDED_FLAG_KEYS)) section[p] = false;
    }
    perms[type] = section;
  }
  return perms;
}
