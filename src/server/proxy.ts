import { isIP } from 'node:net';

const SETTING = 'ADMIN_PANEL_TRUST_PROXY';

/**
 * The number of proxies in front of the panel, or `undefined` when the setting is absent or blank.
 * @throws {Error} For anything but a whole number from 0, so that a typing error is not read as unset.
 */
export function parseTrustedProxies(value: string | undefined): number | undefined {
  const input = value?.trim();
  if (!input) return undefined;
  const count = Number(input);
  if (!/^\d+$/.test(input) || !Number.isSafeInteger(count)) {
    throw new Error(
      `${SETTING} must be the number of proxies in front of the panel (0 for none), got ${JSON.stringify(input)}.`,
    );
  }
  return count;
}

/** What the panel does with visitors' addresses, for the startup log. */
export function describeTrustedProxies(count: number | undefined): string {
  if (count === undefined) {
    return (
      'Visitor addresses are not passed on: LibreChat sees all visitors of the panel under one address. ' +
      `To pass them on, set ${SETTING} to the number of proxies in front of the panel (0 for none).`
    );
  }
  return (
    `Visitor addresses are passed on to LibreChat, with ${count} trusted ${count === 1 ? 'proxy' : 'proxies'} in front of the panel (${SETTING}). ` +
    'LibreChat uses them when its own TRUST_PROXY is 1 or more.'
  );
}

/** A plain IP address: without a port, brackets or the IPv4-in-IPv6 prefix. `undefined` for anything else. */
function toAddress(value: string | undefined): string | undefined {
  const input = value?.trim() ?? '';
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(input)?.[1];
  const withPort = /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(input)?.[1];
  const address = (bracketed ?? withPort ?? input).replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  return isIP(address) ? address : undefined;
}

/**
 * The visitor's address: the connection's own when no proxy is trusted, else the entry of
 * `X-Forwarded-For` that the outermost trusted proxy added, counted from the right. LibreChat reads
 * its `TRUST_PROXY` by the same rule.
 */
export function readVisitorAddress(
  proxies: number,
  connection: string | undefined,
  forwardedFor: string | undefined,
): string | undefined {
  const forwarded = forwardedFor?.trim() ? forwardedFor.split(',').reverse() : [];
  const chain = [connection, ...forwarded];
  return toAddress(chain[Math.min(proxies, chain.length - 1)]);
}
