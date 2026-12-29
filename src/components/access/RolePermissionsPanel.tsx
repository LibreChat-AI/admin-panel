import { useState } from 'react';
import { Switch } from '@clickhouse/click-ui';
import { PermissionTypes } from 'librechat-data-provider';
import type * as t from '@/types';
import { SelectAllHeader } from '@/components/shared';
import { ADDED_TYPE_FIELDS } from '@/constants';
import { useLocalize } from '@/hooks';
import { cn, permissionFlags } from '@/utils';

const PERMISSION_TYPE_ORDER: t.RolePermissionType[] = [
  PermissionTypes.PROMPTS,
  PermissionTypes.AGENTS,
  PermissionTypes.MEMORIES,
  PermissionTypes.MCP_SERVERS,
  PermissionTypes.REMOTE_AGENTS,
  PermissionTypes.SKILLS,
  'ARTIFACTS',
  'PROJECTS',
  PermissionTypes.SHARED_LINKS,
  PermissionTypes.SCHEDULES,
  'AGENT_EVENTS',
  PermissionTypes.BOOKMARKS,
  PermissionTypes.MULTI_CONVO,
  PermissionTypes.TEMPORARY_CHAT,
  PermissionTypes.RUN_CODE,
  PermissionTypes.WEB_SEARCH,
  PermissionTypes.FILE_SEARCH,
  PermissionTypes.FILE_CITATIONS,
  PermissionTypes.PEOPLE_PICKER,
  PermissionTypes.MARKETPLACE,
];

export function RolePermissionsPanel({
  permissions,
  onChange,
  disabled,
}: t.RolePermissionsPanelProps) {
  const localize = useLocalize();
  const [expanded, setExpanded] = useState<ReadonlySet<t.RolePermissionType>>(new Set());
  const types = PERMISSION_TYPE_ORDER.filter(
    (type) => permissions[type] || !(type in ADDED_TYPE_FIELDS),
  );
  const isMulti = (type: t.RolePermissionType) =>
    permissionFlags(type, permissions[type]).length > 1;
  const multiPermTypes = types.filter(isMulti);
  const singlePermTypes = types.filter((type) => !isMulti(type));

  const toggleExpanded = (type: t.RolePermissionType) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const handleToggle = (type: t.RolePermissionType, perm: string, value: boolean) => {
    const updated = { ...permissions };
    updated[type] = { ...updated[type], [perm]: value };
    onChange(updated);
  };

  const handleToggleAll = (type: t.RolePermissionType, value: boolean) => {
    const updated = { ...permissions };
    const perms = permissionFlags(type, permissions[type]);
    const section: Record<string, boolean> = {};
    for (const p of perms) section[p] = value;
    updated[type] = section;
    onChange(updated);
  };

  const descKey = (type: t.RolePermissionType) => `com_perm_desc_${type}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Expandable permission cards */}
      <div className="flex flex-col gap-2">
        {multiPermTypes.map((type) => {
          const section = permissions[type] ?? {};
          const perms = permissionFlags(type, section);
          const allEnabled = perms.every((p) => section[p] === true);
          const isOpen = expanded.has(type);
          const description = localize(descKey(type));
          const hasDescription = description !== descKey(type);
          const label = localize(`com_perm_type_${type}`);
          const panelId = `perm-group-${type}`;

          return (
            <div key={type} className="rounded-lg border border-(--cui-color-stroke-default)">
              <SelectAllHeader
                open={isOpen}
                onToggle={() => toggleExpanded(type)}
                controls={panelId}
                label={label}
                description={hasDescription ? description : undefined}
                summary={
                  allEnabled
                    ? localize('com_ui_all')
                    : `${perms.filter((p) => section[p]).length}/${perms.length}`
                }
                switchId={`perm-all-${type}`}
                switchLabel={`${label}: ${localize('com_ui_select_all')}`}
                checked={allEnabled}
                onCheckedChange={(v) => handleToggleAll(type, v)}
                disabled={disabled}
              />
              {isOpen && (
                <div
                  id={panelId}
                  className="border-t border-(--cui-color-stroke-default) px-4 py-2"
                >
                  <div className="flex flex-col gap-1 pl-6">
                    {perms.map((perm) => (
                      <label
                        key={perm}
                        htmlFor={disabled ? undefined : `perm-${type}-${perm}`}
                        className={cn(
                          'flex items-center justify-between py-1.5',
                          disabled ? 'cursor-default' : 'cursor-pointer',
                        )}
                      >
                        <span className="text-sm text-(--cui-color-text-muted)">
                          {localize(`com_perm_${perm}`)}
                        </span>
                        <Switch
                          id={`perm-${type}-${perm}`}
                          checked={section[perm] ?? false}
                          onCheckedChange={(v) => handleToggle(type, perm, v)}
                          disabled={disabled}
                          aria-label={`${label}: ${localize(`com_perm_${perm}`)}`}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Clustered single-permission toggles */}
      {singlePermTypes.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-(--cui-color-text-muted)">
            {localize('com_perm_features')}
          </span>
          <div
            className={
              singlePermTypes.length > 6
                ? 'grid min-w-0 grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 md:grid-cols-3'
                : 'flex flex-wrap gap-x-6 gap-y-1.5'
            }
          >
            {singlePermTypes.map((type) => {
              const section = permissions[type] ?? {};
              const [perm] = permissionFlags(type, section);
              const switchId = `perm-${type}-${perm}`;
              return (
                <label
                  key={type}
                  htmlFor={disabled ? undefined : switchId}
                  className={cn(
                    'flex w-fit items-center gap-2 rounded-md px-2 py-1 text-sm text-(--cui-color-text-default)',
                    disabled ? 'cursor-default' : 'cursor-pointer',
                  )}
                >
                  <span className="shrink-0">
                    <Switch
                      id={switchId}
                      checked={section[perm] ?? false}
                      onCheckedChange={(v) => handleToggle(type, perm, v)}
                      disabled={disabled}
                      aria-label={localize(`com_perm_type_${type}`)}
                    />
                  </span>
                  <span className="wrap-break-word" title={localize(`com_perm_type_${type}`)}>
                    {localize(`com_perm_type_${type}`)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
