import { describe, expect, it } from 'vitest';
import { parseTrustedProxies, readVisitorAddress, describeTrustedProxies } from './proxy';

describe('parseTrustedProxies', () => {
  it.each([undefined, '', '  '])('reads %j as not set', (value) => {
    expect(parseTrustedProxies(value)).toBeUndefined();
  });

  it.each([
    ['0', 0],
    [' 1 ', 1],
    ['2', 2],
  ])('reads %j as %i', (value, count) => {
    expect(parseTrustedProxies(value)).toBe(count);
  });

  it.each(['-1', 'true', 'abc', '1.5', '1e3', '0x1', '1,2', '9'.repeat(20)])(
    'refuses %j and names the setting',
    (value) => {
      expect(() => parseTrustedProxies(value)).toThrow(
        /ADMIN_PANEL_TRUST_PROXY must be the number/,
      );
    },
  );
});

describe('readVisitorAddress', () => {
  it.each([
    [
      'no proxy: the connection, whatever the header says',
      0,
      '192.0.2.1',
      '198.51.100.1',
      '192.0.2.1',
    ],
    ['one proxy: the entry it added', 1, '10.0.0.1', '198.51.100.1, 192.0.2.1', '192.0.2.1'],
    [
      'two proxies: the entry the outer one added',
      2,
      '10.0.0.1',
      '198.51.100.1, 192.0.2.1, 10.0.0.2',
      '192.0.2.1',
    ],
    ['a proxy that adds no header: the connection', 1, '10.0.0.1', undefined, '10.0.0.1'],
    ['a blank header: the connection', 1, '10.0.0.1', ' ', '10.0.0.1'],
    ['fewer entries than proxies: the first entry', 3, '10.0.0.1', '192.0.2.1', '192.0.2.1'],
    ['IPv4 written as IPv6', 0, '::ffff:192.0.2.1', undefined, '192.0.2.1'],
    ['IPv6', 1, '10.0.0.1', '2001:db8::1', '2001:db8::1'],
    ['an entry with a port', 1, '10.0.0.1', '192.0.2.1:51234', '192.0.2.1'],
    ['a bracketed IPv6 entry with a port', 1, '10.0.0.1', '[2001:db8::1]:51234', '2001:db8::1'],
    ['an entry that is no address', 1, '10.0.0.1', '192.0.2.1, unknown', undefined],
    ['an empty last entry', 1, '10.0.0.1', '192.0.2.1,', undefined],
    ['an unknown connection', 0, undefined, '192.0.2.1', undefined],
  ])('%s', (_case, proxies, connection, forwardedFor, expected) => {
    expect(readVisitorAddress(proxies, connection, forwardedFor)).toBe(expected);
  });
});

describe('describeTrustedProxies', () => {
  it('says whether addresses are passed on, and names the setting', () => {
    expect(describeTrustedProxies(undefined)).toMatch(/not passed on.*set ADMIN_PANEL_TRUST_PROXY/);
    expect(describeTrustedProxies(0)).toMatch(/are passed on to LibreChat, with 0 trusted proxies/);
    expect(describeTrustedProxies(1)).toMatch(/with 1 trusted proxy in front/);
    expect(describeTrustedProxies(2)).toMatch(/are passed on to LibreChat, with 2 trusted proxies/);
  });
});
