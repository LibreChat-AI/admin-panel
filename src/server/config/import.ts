import { z } from 'zod';
import yaml from 'js-yaml';
import { configSchema } from 'librechat-data-provider';
import { createServerFn } from '@tanstack/react-start';
import { SystemCapabilities } from '@librechat/data-schemas/capabilities';
import type { core } from 'zod';
import type * as t from '@/types';
import { isConfigRecord, findUnknownEnumValue, findUnknownImportPaths } from '@/utils';
import { requireCapability } from '../capabilities';

/** Longest YAML an import reads, and the most text its settings may hold. */
const MAX_IMPORT_LENGTH = 3_000_000;
/** Most values an import may hold; a large librechat.yaml has a few thousand. */
const MAX_IMPORT_VALUES = 50_000;
const TOO_LARGE_MESSAGE = 'This configuration is too large to import';

/** Leaf paths of `raw` the bundled config schema does not describe (AppService aliases resolved). */
export function findUnknownConfigPaths(raw: Record<string, t.ConfigValue>): string[] {
  return findUnknownImportPaths(raw);
}

/** Whether `root` holds more than an import may. A value shared through a YAML alias counts once per use. */
function isTooLarge(root: t.ConfigValue): boolean {
  const pending: t.ConfigValue[] = [root];
  let values = 0;
  let length = 0;
  while (pending.length > 0) {
    const value = pending.pop();
    values += 1;
    if (typeof value === 'string') length += value.length;
    if (values + pending.length > MAX_IMPORT_VALUES || length > MAX_IMPORT_LENGTH) return true;
    if (Array.isArray(value)) {
      for (const item of value) pending.push(item);
      continue;
    }
    if (value === undefined || !isConfigRecord(value)) continue;
    for (const [key, child] of Object.entries(value)) {
      length += key.length;
      pending.push(child);
    }
  }
  return false;
}

/** What a non-object value is, in Zod's words ("Expected object, received array"). */
function received(value: t.ConfigValue): string {
  if (Array.isArray(value)) return 'array';
  return value === null ? 'null' : typeof value;
}

/**
 * Problems of an imported `mcpServers` block before a target is chosen: it
 * must hold servers by name, each an object. Whether a server is complete
 * depends on the target (a sparse `github: { timeout: 120000 }` overrides
 * the target's own `github`), so the preview validates each one merged onto
 * the chosen target's servers, as the save does.
 */
function mcpShapeErrors(servers: t.ConfigValue): t.ImportValidationError[] {
  if (servers === undefined) return [];
  if (!isConfigRecord(servers)) {
    return [{ path: 'mcpServers', message: `Expected object, received ${received(servers)}` }];
  }
  return Object.entries(servers).flatMap(([name, server]) =>
    isConfigRecord(server)
      ? []
      : [{ path: `mcpServers.${name}`, message: `Expected object, received ${received(server)}` }],
  );
}

/**
 * The schema's issues, split: text values an enum doesn't list
 * (`findUnknownEnumValue`), which import keeps and the review names, and
 * every other issue, which fails the parse.
 */
function splitIssues(issues: core.$ZodIssue[]): {
  errors: t.ImportValidationError[];
  unknownEnumValues: t.ImportEnumValue[];
} {
  const errors: t.ImportValidationError[] = [];
  const unknownEnumValues: t.ImportEnumValue[] = [];
  for (const issue of issues) {
    const path = issue.path.map(String).join('.');
    const unknown = findUnknownEnumValue(issue, configSchema);
    if (unknown) {
      unknownEnumValues.push({ path, ...unknown });
    } else {
      errors.push({ path, message: issue.message });
    }
  }
  return { errors, unknownEnumValues };
}

/**
 * Parses and validates pasted/uploaded YAML for import. MCP servers are
 * checked for shape only (`mcpShapeErrors`): the preview validates them
 * against the chosen target. Validation runs on a copy with `version`
 * replaced (a snippet need not carry it, and import never writes it, so
 * `version: 1.2` read as a number must not fail), but the result
 * is the raw parsed object: no Zod defaults are injected and keys the bundled
 * schema does not know are kept (and reported in `unknownPaths`). So are
 * text values an enum doesn't list (`unknownEnumValues`): a newer LibreChat
 * may know them (v0.8.8 and later refuse one they don't on save). Keys the
 * admin API can't store do not fail the parse: the import plan leaves out
 * only the leaves that carry them, and only when they would be written.
 */
export function parseConfigYaml(yamlContent: string): t.ImportParseResult {
  const failure = (
    error: string,
    extra: Pick<t.ImportParseResult, 'validationErrors' | 'mark'> = {},
  ): t.ImportParseResult => ({
    success: false,
    error,
    appConfig: null,
    unknownPaths: [],
    unknownEnumValues: [],
    ...extra,
  });

  if (yamlContent.length > MAX_IMPORT_LENGTH) return failure(TOO_LARGE_MESSAGE);

  let rawConfig: unknown;
  try {
    rawConfig = yaml.load(yamlContent, { schema: yaml.JSON_SCHEMA });
  } catch (parseError) {
    const { mark, reason } = parseError as {
      mark?: { line: number; column: number };
      reason?: string;
    };
    if (!mark) return failure('Invalid YAML syntax. Please check the content for syntax errors.');
    const line = mark.line + 1;
    const column = mark.column + 1;
    return failure(
      `Invalid YAML syntax (line ${line}, column ${column})${reason ? `: ${reason}` : ''}`,
      { mark: { line, column } },
    );
  }

  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return failure('YAML did not produce a valid configuration object');
  }

  const appConfig = rawConfig as t.ConfigRecord;
  if (isTooLarge(appConfig)) return failure(TOO_LARGE_MESSAGE);

  const { mcpServers, ...rest } = appConfig;
  const result = configSchema.safeParse({ ...rest, version: '1.0.0' }, { reportInput: true });
  const { errors, unknownEnumValues } = splitIssues(result.success ? [] : result.error.issues);
  const validationErrors = [...errors, ...mcpShapeErrors(mcpServers)];
  if (validationErrors.length > 0) {
    return failure('Config validation failed', { validationErrors });
  }

  return {
    success: true,
    appConfig,
    unknownPaths: findUnknownConfigPaths(appConfig),
    unknownEnumValues,
  };
}

export const parseImportedYaml = createServerFn({ method: 'POST' })
  .validator(z.object({ yamlContent: z.string() }))
  .handler(async ({ data }) => {
    await requireCapability(SystemCapabilities.MANAGE_CONFIGS);
    return parseConfigYaml(data.yamlContent);
  });
