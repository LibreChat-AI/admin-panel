import { describe, expect, it } from 'vitest';
import { ACCESS_CAPABILITIES } from '@/constants';
import { maySee } from './visibility';

const holding =
  (...held: string[]) =>
  (capability: string) =>
    held.includes(capability);

describe('maySee', () => {
  it.each([
    [[], false],
    [['read:roles'], true],
    [['read:groups'], true],
    [['manage:projects'], false],
    [['read:users'], false],
    [['manage:projects', 'read:users'], true],
  ])('shows Access to somebody with %j: %s', (held, shown) => {
    expect(maySee(ACCESS_CAPABILITIES, holding(...held))).toBe(shown);
  });

  it('takes one capability, or none', () => {
    expect(maySee(undefined, holding())).toBe(true);
    expect(maySee('read:configs', holding())).toBe(false);
    expect(maySee('read:configs', holding('read:configs'))).toBe(true);
  });
});
