import { PermissionTypes } from 'librechat-data-provider';
import type * as t from '@/types';

/**
 * What to save for a role this dialog created, after `saved` (absent on the first save).
 *
 * A people picker lookup that was never on is left out: LibreChat refuses a sharing scope
 * whose lookup it is told is off, and turns on the ones a scope needs when they are not
 * mentioned. A lookup that is not stored counts as off.
 */
export function newRolePermissions(
  chosen: t.RolePermissions,
  saved: t.RolePermissions | null,
): t.PermissionChanges {
  const held: t.PermissionChanges = chosen;
  const before: t.PermissionChanges = saved ?? {};
  const sent: t.PermissionChanges = {};
  for (const [type, flags] of Object.entries(held)) {
    const changes = Object.entries(flags).filter(([flag, value]) => before[type]?.[flag] !== value);
    if (saved && changes.length === 0) continue;
    if (type !== PermissionTypes.PEOPLE_PICKER) {
      sent[type] = flags;
      continue;
    }
    const lookups = changes.filter(([flag, value]) => value || before[type]?.[flag] === true);
    if (lookups.length > 0) sent[type] = Object.fromEntries(lookups);
  }
  return sent;
}
