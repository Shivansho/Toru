import { z } from 'zod';

export function campusConfig(name: string | undefined, domain: string | undefined) {
  const host = z
    .string()
    .max(253)
    .regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/)
    .parse(domain);
  const suffix = '@' + host.replaceAll('.', '\\.') + '$';
  return {
    name: z.string().trim().min(2).max(120).parse(name),
    domains: [host],
    studentPattern:
      String.raw`^[a-z0-9]+\.[a-z0-9]+_(?<branch>[a-z]+)\.(?<programme>[a-z]+)(?<yy>(?:20)?\d{2})` +
      suffix,
    staffPattern: String.raw`^[a-z0-9.]+` + suffix,
    programmeLengths: { cs: 4, cse: 4 },
    retentionSettings: { globalMessages: 30, chatSessions: 3 },
    featureFlags: { dailyAliasRotation: false },
    matcherSettings: { timeoutSecs: 25, minPoolSize: 2 },
  };
}
