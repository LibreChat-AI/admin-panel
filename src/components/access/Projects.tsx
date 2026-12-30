import { useState } from 'react';
import { Button, Icon } from '@clickhouse/click-ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type * as t from '@/types';
import { BusyButton, EmptyState, LoadingState, TrashButton } from '@/components/shared';
import { handOverProjectFn, ownedProjectsQueryOptions, projectPeopleQueryOptions } from '@/server';
import { cn, errorText, notifySuccess } from '@/utils';
import { useLocalize } from '@/hooks';

const REFUSAL_KEYS: Record<t.HandOverRefusal, string> = {
  not_found: 'com_projects_refused_gone',
  forbidden: 'com_projects_refused_forbidden',
  not_member: 'com_projects_refused_member',
  self: 'com_projects_refused_self',
  no_projects: 'com_projects_refused_role',
  limit: 'com_projects_refused_limit',
  busy: 'com_projects_refused_busy',
};

const errorClass = 'm-0 text-sm text-(--cui-color-text-danger)';

/** The projects somebody owns, by name only, with what an admin may do about them. */
export function ProjectList({ userId, onHandOver, onDelete }: t.ProjectListProps) {
  const localize = useLocalize();
  const { data, error, isLoading } = useQuery(ownedProjectsQueryOptions(userId));
  if (data?.available === false) {
    return <EmptyState message={localize('com_projects_unavailable')} />;
  }

  const describe = ({ people, others, createdAt }: t.OwnedProject) =>
    [
      people + others === 0 && localize('com_projects_private'),
      people > 0 && localize('com_projects_people', { count: people }),
      others > 0 && localize('com_projects_others', { count: others }),
      createdAt &&
        localize('com_projects_created', { date: new Date(createdAt).toLocaleDateString() }),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <section aria-label={localize('com_projects_title')} className="flex flex-col gap-1.5">
      <h3 className="m-0 text-xs font-medium text-(--cui-color-text-muted)">
        {localize('com_projects_title')}
      </h3>
      {isLoading && <LoadingState />}
      {error && (
        <p role="alert" className={errorClass}>
          {errorText(error, localize('com_projects_load_failed'), localize)}
        </p>
      )}
      {data && data.projects.length === 0 && (
        <EmptyState message={localize('com_projects_empty')} className="py-1 text-xs" />
      )}
      {data && data.projects.length > 0 && (
        <ul
          role="list"
          className="flex max-h-64 flex-col divide-y divide-(--cui-color-stroke-default) overflow-auto rounded-lg border border-(--cui-color-stroke-default)"
        >
          {data.projects.map((project) => (
            <li key={project.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm text-(--cui-color-text-default)">
                  {project.name}
                </span>
                <span className="text-xs text-(--cui-color-text-muted)">{describe(project)}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {project.people > 0 ? (
                  <Button
                    htmlType="button"
                    type="secondary"
                    label={localize('com_projects_hand_over')}
                    aria-label={localize('com_projects_hand_over_name', { name: project.name })}
                    onClick={() => onHandOver(project)}
                  />
                ) : (
                  <span className="text-xs text-(--cui-color-text-muted)">
                    {localize('com_projects_nobody')}
                  </span>
                )}
                <TrashButton
                  onClick={() => onDelete(project)}
                  ariaLabel={localize('com_projects_delete_name', { name: project.name })}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.total > data.projects.length && (
        <p className="m-0 text-xs text-(--cui-color-text-muted)">
          {localize('com_projects_more', { shown: data.projects.length, total: data.total })}
        </p>
      )}
    </section>
  );
}

/** Picks which member becomes the owner. Only members are listed, and only their names. */
export function HandOverPanel({ project, ownerId, ownerName, onDone }: t.HandOverPanelProps) {
  const localize = useLocalize();
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState<t.ProjectPerson | null>(null);
  const { data: people = [], error, isLoading } = useQuery(projectPeopleQueryOptions(project.id));

  const handOver = useMutation({
    mutationFn: (person: t.ProjectPerson) =>
      handOverProjectFn({ data: { projectId: project.id, userId: person.id } }),
    onSuccess: async (result, person) => {
      if (!result.ok) return;
      void queryClient.invalidateQueries({ queryKey: ['ownedProjects', person.id] });
      /** The row that opened this is gone before it closes, so focus does not go back to it. */
      await queryClient.invalidateQueries({ queryKey: ['ownedProjects', ownerId] });
      notifySuccess(localize('com_projects_done', { name: person.name, project: project.name }));
      onDone();
    },
  });

  const refusal = handOver.data?.ok === false ? handOver.data.code : null;
  const failure = handOver.error ?? error;
  const problem = refusal
    ? localize(REFUSAL_KEYS[refusal], { name: chosen?.name ?? '' })
    : failure && errorText(failure, localize('com_projects_failed'), localize);

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm text-(--cui-color-text-default)">
        {localize('com_projects_hand_over_desc', { project: project.name, owner: ownerName })}
      </p>
      {isLoading && <LoadingState />}
      {!isLoading && !error && people.length === 0 && (
        <EmptyState message={localize('com_projects_nobody')} />
      )}
      {people.length > 0 && (
        <div
          role="radiogroup"
          aria-label={localize('com_projects_new_owner')}
          className="flex max-h-64 flex-col divide-y divide-(--cui-color-stroke-default) overflow-auto rounded-lg border border-(--cui-color-stroke-default)"
        >
          {people.map((person) => (
            <label
              key={person.id}
              className={cn(
                'flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-(--cui-color-text-default) hover:bg-(--cui-color-background-hover)',
                handOver.isPending && 'pointer-events-none opacity-50',
              )}
            >
              <input
                type="radio"
                name="new-owner"
                checked={chosen?.id === person.id}
                disabled={handOver.isPending}
                onChange={() => {
                  handOver.reset();
                  setChosen(person);
                }}
              />
              <span aria-hidden="true" className="flex">
                <Icon name="user" size="xs" />
              </span>
              <span className="truncate">{person.name}</span>
            </label>
          ))}
        </div>
      )}
      {problem && (
        <p role="alert" className={errorClass}>
          {problem}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          htmlType="button"
          type="secondary"
          label={localize('com_ui_cancel')}
          onClick={onDone}
        />
        <BusyButton
          htmlType="button"
          type="primary"
          label={localize('com_projects_make_owner')}
          busy={handOver.isPending}
          disabled={!chosen}
          onClick={() => chosen && handOver.mutate(chosen)}
        />
      </div>
    </div>
  );
}
