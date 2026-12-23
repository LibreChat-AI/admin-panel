import type * as t from '@/types';
import { AGENT_CATEGORY_LIST_PATH } from '@/constants';
import { isConfigRecord, trimmedText } from '@/utils';

/** A category's value as LibreChat compares it: without outer spaces, in any letter case. */
function comparedValue(entry: t.ConfigValue): string {
  return isConfigRecord(entry) ? trimmedText(entry.value).toLowerCase() : '';
}

/** One issue for each added or changed category whose value another one has. */
function duplicateIssues({ items, edit }: t.PendingCollection): t.ConfigIssue[] {
  const byValue = new Map<string, number[]>();
  items.forEach((item, index) => {
    const value = comparedValue(item);
    if (value) byValue.set(value, [...(byValue.get(value) ?? []), index]);
  });
  return [...byValue].flatMap(([value, indexes]) => {
    const owner =
      indexes.find((index) => {
        const origin = edit.origins[index];
        return origin != null && comparedValue(origin.baseline) === value;
      }) ?? indexes[0];
    return indexes.flatMap((index): t.ConfigIssue[] => {
      const origin = edit.origins[index];
      const isUntouched = origin != null && comparedValue(origin.baseline) === value;
      if (index === owner || isUntouched) return [];
      return [
        {
          path: `${AGENT_CATEGORY_LIST_PATH}.${index}.value`,
          code: 'category_duplicate',
          message: 'is already used by another category',
          params: { position: owner + 1 },
        },
      ];
    });
  });
}

/**
 * The save-blocking issues with the agent categories that repeat a value
 * (LibreChat keeps the first and drops the others without a word), each at
 * its value field. The save pipeline's own duplicate issues for the list are
 * left out: they compare letter case and name the entry that had it first.
 */
export function withCategoryIssues(
  issues: t.ConfigIssue[],
  changeSet: t.ConfigChangeSet,
): t.ConfigIssue[] {
  const pending = changeSet.collections.find(
    ({ collection }) => collection.path === AGENT_CATEGORY_LIST_PATH,
  );
  const duplicates = pending ? duplicateIssues(pending) : [];
  if (duplicates.length === 0) return issues;
  const isReplaced = (issue: t.ConfigIssue): boolean =>
    issue.code === 'DUPLICATE_ENTRY' && issue.path.startsWith(AGENT_CATEGORY_LIST_PATH);
  return [...issues.filter((issue) => !isReplaced(issue)), ...duplicates];
}
