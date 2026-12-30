import { useCallback, useRef, useState } from 'react';
import { Dialog } from '@clickhouse/click-ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AdminUserSearchResult } from '@librechat/data-schemas';
import type * as t from '@/types';
import { Avatar, EmptyState, UserSearchInline } from '@/components/shared';
import { HandOverPanel, ProjectList } from './Projects';
import { useLocalize, useReturnFocus } from '@/hooks';
import { errorText, notifySuccess } from '@/utils';
import { ConfirmDialog } from './ConfirmDialog';
import { deleteProjectFn } from '@/server';

/** Finds a person, and hands over or deletes the projects they own. */
export function ProjectsTab() {
  const localize = useLocalize();
  const queryClient = useQueryClient();
  const [owner, setOwner] = useState<AdminUserSearchResult | null>(null);
  const [handing, setHanding] = useState<t.OwnedProject | null>(null);
  const [deleting, setDeleting] = useState<t.OwnedProject | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  /** Where focus goes when the project whose button opened a dialog is no longer listed. */
  const searchField = useCallback(() => searchRef.current?.querySelector('input') ?? null, []);
  const returnFocus = useReturnFocus(!!handing, searchField);

  const remove = useMutation({
    mutationFn: (project: t.OwnedProject) => deleteProjectFn({ data: { projectId: project.id } }),
    onSuccess: (_data, project) => {
      void queryClient.invalidateQueries({ queryKey: ['ownedProjects', owner?.id] });
      notifySuccess(localize('com_projects_deleted', { name: project.name }));
      setDeleting(null);
    },
  });
  const cancelDelete = () => {
    remove.reset();
    setDeleting(null);
  };

  return (
    <div className="-m-1 flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-1">
      <div ref={searchRef} className="max-w-xl">
        <UserSearchInline
          existingIds={[]}
          onAdd={setOwner}
          listboxId="project-owner-results"
          placeholder={localize('com_projects_find')}
        />
      </div>
      {!owner && <EmptyState message={localize('com_projects_find_hint')} />}
      {owner && (
        <div className="flex max-w-3xl flex-col gap-4">
          <div className="flex items-center gap-3">
            <Avatar name={owner.name} size="md" />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-base font-semibold text-(--cui-color-text-default)">
                {owner.name}
              </span>
              <span className="truncate text-sm text-(--cui-color-text-muted)">{owner.email}</span>
            </div>
          </div>
          <ProjectList
            key={owner.id}
            userId={owner.id}
            onHandOver={setHanding}
            onDelete={setDeleting}
          />
        </div>
      )}

      <Dialog
        open={!!handing}
        onOpenChange={(open) => {
          if (!open) setHanding(null);
        }}
      >
        <Dialog.Content
          title={localize('com_projects_hand_over_title')}
          showClose
          onCloseAutoFocus={returnFocus}
          className="modal-frost max-w-lg!"
        >
          {handing && owner && (
            <HandOverPanel
              project={handing}
              ownerId={owner.id}
              ownerName={owner.name}
              onDone={() => setHanding(null)}
            />
          )}
        </Dialog.Content>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        title={localize('com_projects_delete_title')}
        description={localize('com_projects_delete_desc', {
          name: deleting?.name ?? '',
          count: (deleting?.people ?? 0) + (deleting?.others ?? 0),
        })}
        confirmLabel={localize('com_ui_delete')}
        saving={remove.isPending}
        error={
          remove.error
            ? errorText(remove.error, localize('com_projects_delete_failed'), localize)
            : undefined
        }
        onConfirm={() => deleting && remove.mutate(deleting)}
        onCancel={cancelDelete}
        returnFocusTo={searchField}
      />
    </div>
  );
}
