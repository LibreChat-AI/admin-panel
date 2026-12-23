import type * as t from '@/types';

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
