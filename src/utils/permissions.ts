import { Permissions } from 'librechat-data-provider';
import type * as t from '@/types';
import {
  SHARE_GROUPS,
  ADDED_FLAG_KEYS,
  ADDED_TYPE_FIELDS,
  SHARE_GROUPS_TYPES,
  PERMISSION_TYPE_SCHEMA,
} from '@/constants';

/** What LibreChat lets a role do that is stored without the flag; every other missing flag is a no. */
const ALLOWED_WHEN_ABSENT: t.PermissionChanges = {
  PROJECTS: { [Permissions.USE]: true, [Permissions.CREATE]: true },
};

/** The flags of a permission type in display order; one only newer servers have needs `section` to hold it. */
export function permissionFlags(
  type: t.RolePermissionType,
  section: Record<string, boolean> | undefined,
): string[] {
  return PERMISSION_TYPE_SCHEMA[type].filter(
    (flag) => !(flag in ADDED_FLAG_KEYS) || section?.[flag] != null,
  );
}

/** The permissions a server with these rules has beyond `defaultPermissions`, all off. */
export function addedPermissions(rules: t.ConfigInterfaceRules): t.PermissionChanges {
  const typeFields: Readonly<Record<string, string>> = ADDED_TYPE_FIELDS;
  const added: t.PermissionChanges = {};
  for (const [type, flags] of Object.entries(PERMISSION_TYPE_SCHEMA)) {
    const field = typeFields[type];
    if (field && !rules.permissionFields.includes(field)) continue;
    const held = flags.filter((flag) => {
      if (flag === SHARE_GROUPS) return false;
      const key = ADDED_FLAG_KEYS[flag];
      return key ? rules.permissionSubKeys.includes(key) : field != null;
    });
    if (held.length > 0) added[type] = Object.fromEntries(held.map((flag) => [flag, false]));
  }
  return added;
}

/** `chosen` with the `added` permissions it does not hold yet. */
export function withAddedPermissions(
  chosen: t.RolePermissions,
  added: t.PermissionChanges,
): t.RolePermissions {
  const held: t.PermissionChanges = chosen;
  const missing: t.PermissionChanges = {};
  for (const [type, flags] of Object.entries(added)) missing[type] = { ...flags, ...held[type] };
  return withPermissionChanges(chosen, missing);
}

/** A stored role's permissions with the `added` ones it lacks as LibreChat applies them. */
export function withStoredPermissions(
  stored: t.RolePermissions,
  added: t.PermissionChanges,
): t.RolePermissions {
  const applied = { ...added };
  for (const [type, flags] of Object.entries(ALLOWED_WHEN_ABSENT)) {
    if (added[type]) applied[type] = { ...added[type], ...flags };
  }
  return withAddedPermissions(stored, applied);
}

/**
 * `permissions` with `SHARE_GROUPS` as LibreChat applies it (`getShareScopes`):
 * a role stored without the flag shares with groups when it has `SHARE`.
 */
export function withShareGroups(permissions: t.RolePermissions): t.RolePermissions {
  const resolved = { ...permissions };
  for (const type of SHARE_GROUPS_TYPES) {
    const section = permissions[type];
    if (!section && type in ADDED_TYPE_FIELDS) continue;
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
