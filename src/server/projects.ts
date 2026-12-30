import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import type * as t from '@/types';
import { apiFetch, apiErrorBodyMessage, extractApiError } from './utils/api';

/** LibreChat's largest page. */
const PAGE = 200;

const REFUSALS: ReadonlySet<string> = new Set<t.HandOverRefusal>([
  'not_found',
  'forbidden',
  'not_member',
  'self',
  'no_projects',
  'limit',
  'busy',
]);

const isRefusal = (code: string | undefined): code is t.HandOverRefusal =>
  code != null && REFUSALS.has(code);

const projectPath = (id: string) => `/api/admin/projects/${encodeURIComponent(id)}`;

/** A 404 here can only be a server without the route: a person without projects has an empty list. */
export const getOwnedProjectsFn = createServerFn({ method: 'GET' })
  .validator(z.object({ userId: z.string() }))
  .handler(async ({ data }): Promise<t.OwnedProjects> => {
    const query = new URLSearchParams({ userId: data.userId, limit: String(PAGE) });
    const response = await apiFetch(`/api/admin/projects?${query.toString()}`);
    if (response.status === 404) return { available: false, projects: [], total: 0 };
    if (!response.ok) await extractApiError(response, 'Failed to fetch projects');
    const { projects, total } = (await response.json()) as Omit<t.OwnedProjects, 'available'>;
    return { available: true, projects, total };
  });

export const ownedProjectsQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ['ownedProjects', userId],
    queryFn: () => getOwnedProjectsFn({ data: { userId } }),
  });

export const getProjectPeopleFn = createServerFn({ method: 'GET' })
  .validator(z.object({ projectId: z.string() }))
  .handler(async ({ data }): Promise<t.ProjectPerson[]> => {
    const response = await apiFetch(`${projectPath(data.projectId)}/people`);
    if (!response.ok) await extractApiError(response, 'Failed to fetch members');
    return ((await response.json()) as { people: t.ProjectPerson[] }).people;
  });

export const projectPeopleQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: ['projectPeople', projectId],
    queryFn: () => getProjectPeopleFn({ data: { projectId } }),
    staleTime: 0,
  });

/** A refusal is an answer the page words; anything else throws. */
export const handOverProjectFn = createServerFn({ method: 'POST' })
  .validator(z.object({ projectId: z.string(), userId: z.string() }))
  .handler(async ({ data }): Promise<t.HandOverResult> => {
    const response = await apiFetch(`${projectPath(data.projectId)}/owner`, {
      method: 'POST',
      body: JSON.stringify({ userId: data.userId }),
    });
    if (response.ok) return { ok: true };
    const body = (await response.json().catch(() => ({}))) as t.ApiErrorBody;
    if (isRefusal(body.code)) return { ok: false, code: body.code };
    throw new Error(apiErrorBodyMessage(body, response.status, 'Failed to hand the project over'));
  });

export const deleteProjectFn = createServerFn({ method: 'POST' })
  .validator(z.object({ projectId: z.string() }))
  .handler(async ({ data }): Promise<void> => {
    const response = await apiFetch(`/api/projects/${encodeURIComponent(data.projectId)}`, {
      method: 'DELETE',
    });
    if (!response.ok) await extractApiError(response, 'Failed to delete the project');
  });
