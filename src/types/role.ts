import type { PermissionTypes, TRole } from 'librechat-data-provider';

/** Permission types of newer LibreChat servers; the published librechat-data-provider lacks them. */
export type AddedPermissionType = 'ARTIFACTS' | 'PROJECTS' | 'AGENT_EVENTS';

export type RolePermissionType = PermissionTypes | AddedPermissionType;

export type RolePermissions = {
  [K in PermissionTypes]: Record<string, boolean>;
} & {
  [K in AddedPermissionType]?: Record<string, boolean>;
};

/** Some flags of some permission types: what a permission update carries. */
export type PermissionChanges = Record<string, Record<string, boolean>>;

export interface Role extends Omit<TRole, 'permissions'> {
  id: string;
  description: string;
  isSystemRole: boolean;
  isActive: boolean;
  userCount: number;
  permissions: RolePermissions;
}
