import type * as t from '@/types';

/** Whether somebody holds what an item asks for: any one entry, where a list needs all of its own. */
export function maySee(
  capability: t.NavItem['capability'],
  hasCapability: (capability: string) => boolean,
): boolean {
  if (!capability) return true;
  if (typeof capability === 'string') return hasCapability(capability);
  return capability.some((entry) =>
    typeof entry === 'string' ? hasCapability(entry) : entry.every(hasCapability),
  );
}
