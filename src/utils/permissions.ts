import { Permissions } from 'librechat-data-provider';
import type { PermissionTypes } from 'librechat-data-provider';
import type * as t from '@/types';
import { PERMISSION_TYPE_SCHEMA, SHARE_GROUPS, SHARE_GROUPS_TYPES } from '@/constants';

/** The flags of a permission type in display order, with `SHARE_GROUPS` when `section` holds it. */
export function permissionFlags(
  type: PermissionTypes,
  section: Record<string, boolean> | undefined,
): string[] {
  const flags = PERMISSION_TYPE_SCHEMA[type];
  if (section?.[SHARE_GROUPS] == null) return flags;
  return flags.flatMap((flag) => (flag === Permissions.SHARE ? [flag, SHARE_GROUPS] : [flag]));
}

/**
 * `permissions` with `SHARE_GROUPS` as LibreChat applies it (`getShareScopes`):
 * a role stored without the flag shares with groups when it has `SHARE`.
 */
export function withShareGroups(permissions: t.RolePermissions): t.RolePermissions {
  const resolved = { ...permissions };
  for (const type of SHARE_GROUPS_TYPES) {
    const section = permissions[type];
    const value = section?.[SHARE_GROUPS] ?? section?.[Permissions.SHARE] === true;
    resolved[type] = { ...section, [SHARE_GROUPS]: value };
  }
  return resolved;
}

/**
 * `changes` as sent to LibreChat, which copies a `SHARE` sent alone to
 * `SHARE_GROUPS`: a changed `SHARE` takes the shown `SHARE_GROUPS` along.
 */
export function withShownShareGroups(
  changes: t.PermissionChanges,
  shown: t.RolePermissions,
): t.PermissionChanges {
  const held: t.PermissionChanges = shown;
  const sent = { ...changes };
  for (const [type, flags] of Object.entries(changes)) {
    const value = held[type]?.[SHARE_GROUPS];
    if (flags[Permissions.SHARE] === undefined || value == null) continue;
    sent[type] = { ...flags, [SHARE_GROUPS]: value };
  }
  return sent;
}

/** The flags of `next` that differ from `saved`, by permission type. */
export function changedPermissions(
  saved: t.RolePermissions,
  next: t.PermissionChanges,
): t.PermissionChanges {
  const held: t.PermissionChanges = saved;
  const changes: t.PermissionChanges = {};
  for (const [type, flags] of Object.entries(next)) {
    for (const [flag, value] of Object.entries(flags)) {
      if (held[type]?.[flag] !== value) changes[type] = { ...changes[type], [flag]: value };
    }
  }
  return changes;
}

/** `saved` with `changes` laid over it, flag by flag. */
export function withPermissionChanges(
  saved: t.RolePermissions,
  changes: t.PermissionChanges,
): t.RolePermissions {
  const held: t.PermissionChanges = saved;
  const merged: t.PermissionChanges = { ...held };
  for (const [type, flags] of Object.entries(changes)) merged[type] = { ...held[type], ...flags };
  return merged as t.RolePermissions;
}
