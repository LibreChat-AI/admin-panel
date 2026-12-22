import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemCapabilities } from '@librechat/data-schemas/capabilities';

const apiFetchMock = vi.fn();

vi.mock('../utils/api', () => ({
  apiFetch: (path: string, init?: RequestInit) => apiFetchMock(path, init),
}));

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    validator: () => ({ handler: (fn: (...args: never[]) => unknown) => fn }),
    handler: (fn: (...args: never[]) => unknown) => fn,
  }),
}));

vi.mock('@tanstack/react-query', () => ({ queryOptions: (opts: unknown) => opts }));

import { parseConfigYaml, parseImportedYaml } from './import';

const YAML = 'balance:\n  startBalance: 777\n';

function hold(capabilities: string[]) {
  apiFetchMock.mockResolvedValue(new Response(JSON.stringify({ capabilities })));
}

beforeEach(() => {
  apiFetchMock.mockReset();
});

describe('parseImportedYaml access', () => {
  it('reads the YAML of an admin who manages configuration', async () => {
    hold([SystemCapabilities.MANAGE_CONFIGS]);
    await expect(parseImportedYaml({ data: { yamlContent: YAML } })).resolves.toMatchObject({
      success: true,
      appConfig: { balance: { startBalance: 777 } },
    });
  });

  it('refuses an admin who can only read configuration', async () => {
    hold([SystemCapabilities.READ_CONFIGS]);
    await expect(parseImportedYaml({ data: { yamlContent: YAML } })).rejects.toThrow(
      'Insufficient permissions: requires manage:configs',
    );
  });

  it('refuses a request without a session', async () => {
    apiFetchMock.mockRejectedValue(new Error('OPENID_SESSION_ENDED'));
    await expect(parseImportedYaml({ data: { yamlContent: YAML } })).rejects.toThrow(
      'OPENID_SESSION_ENDED',
    );
  });
});

describe('parseConfigYaml limits', () => {
  const tooLarge = { success: false, appConfig: null, error: expect.stringMatching(/too large/) };

  it('refuses a text longer than an import may be', () => {
    expect(parseConfigYaml(`#${'x'.repeat(3_000_000)}\n${YAML}`)).toMatchObject(tooLarge);
  });

  it('refuses more settings than an import may hold', () => {
    const items = Array.from({ length: 60_000 }, (_, i) => i).join(', ');
    expect(parseConfigYaml(`items: [${items}]\n`)).toMatchObject(tooLarge);
  });

  it('counts a shared list each time it is used', () => {
    const items = Array.from({ length: 1_000 }, (_, i) => i).join(', ');
    const uses = Array.from({ length: 60 }, () => '*items').join(', ');
    expect(parseConfigYaml(`items: &items [${items}]\nuses: [${uses}]\n`)).toMatchObject(tooLarge);
  });

  it('counts a shared text each time it is used', () => {
    const uses = Array.from({ length: 40 }, () => '*text').join(', ');
    expect(parseConfigYaml(`text: &text ${'x'.repeat(100_000)}\nuses: [${uses}]\n`)).toMatchObject(
      tooLarge,
    );
  });

  it('keeps anchors shared between a few settings', () => {
    const result = parseConfigYaml(
      'registration:\n  allowedDomains: &domains [a.com, b.com]\nactions:\n  allowedDomains: *domains\n',
    );
    expect(result.appConfig).toEqual({
      registration: { allowedDomains: ['a.com', 'b.com'] },
      actions: { allowedDomains: ['a.com', 'b.com'] },
    });
  });

  it('reads a configuration with many settings', () => {
    const entries = Array.from({ length: 5_000 }, (_, i) => `  s${i}:\n    timeout: ${i}`);
    expect(parseConfigYaml(`mcpServers:\n${entries.join('\n')}\n`).success).toBe(true);
  });
});
