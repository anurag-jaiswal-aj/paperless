import dns from 'node:dns/promises';
import net from 'node:net';

export class SsrfValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SsrfValidationError';
  }
}

const PROHIBITED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal'
]);

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inCidr4(ipInt, baseStr, prefixLen) {
  const baseInt = ipv4ToInt(baseStr);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPublicIpv4(ip) {
  const ipInt = ipv4ToInt(ip);
  if (ipInt === null) return false;
  const blocked = [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4]
  ];
  return !blocked.some(([base, prefix]) => inCidr4(ipInt, base, prefix));
}

export function isPublicIp(rawIp) {
  if (typeof rawIp !== 'string') return false;
  const ip = rawIp.trim().toLowerCase();
  const version = net.isIP(ip);
  if (version === 4) {
    return isPublicIpv4(ip);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return false;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      if (net.isIP(mapped) === 4) {
        return isPublicIpv4(mapped);
      }
      // Handle hex-encoded IPv4-mapped IPv6 like ::ffff:7f00:1
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPublicIpv4(v4);
        }
      }
      return false;
    }
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return false; // fc00::/7 ULA
    if ((firstHextet & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return false; // ff00::/8 multicast
    return true;
  }
  return false;
}

export function validateWebhookUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw new SsrfValidationError('Webhook URL must be a string');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new SsrfValidationError('Webhook URL must be between 1 and 2048 characters');
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SsrfValidationError('Webhook URL is malformed');
  }
  if (parsed.protocol !== 'https:') {
    throw new SsrfValidationError('Webhook URL must use https://');
  }
  if (parsed.username || parsed.password) {
    throw new SsrfValidationError('Webhook URL must not contain embedded credentials');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new SsrfValidationError('Webhook URL must use default HTTPS port 443');
  }
  const rawHostname = parsed.hostname.toLowerCase();
  const hostname =
    rawHostname.startsWith('[') && rawHostname.endsWith(']')
      ? rawHostname.slice(1, -1)
      : rawHostname;
  if (!hostname) {
    throw new SsrfValidationError('Webhook URL must include a valid hostname');
  }
  if (
    PROHIBITED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new SsrfValidationError('Webhook destination hostname is prohibited');
  }
  if (net.isIP(hostname) !== 0 && !isPublicIp(hostname)) {
    throw new SsrfValidationError('Webhook destination IP address is prohibited');
  }
  return parsed.toString();
}

export async function resolveAndValidateHost(hostname, lookupFn = dns.lookup) {
  if (net.isIP(hostname) !== 0) {
    if (!isPublicIp(hostname)) {
      throw new SsrfValidationError('Webhook destination IP address is prohibited');
    }
    return { address: hostname, family: net.isIP(hostname) };
  }

  let records;
  try {
    records = await lookupFn(hostname, { all: true, verbatim: true });
  } catch {
    throw new SsrfValidationError('Failed to resolve webhook hostname');
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new SsrfValidationError('Webhook hostname resolved to no addresses');
  }

  for (const record of records) {
    if (!record?.address || !isPublicIp(record.address)) {
      throw new SsrfValidationError('Webhook hostname resolved to a prohibited IP address');
    }
  }

  return { address: records[0].address, family: records[0].family || net.isIP(records[0].address) };
}
