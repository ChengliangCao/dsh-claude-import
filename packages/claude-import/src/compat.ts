/**
 * Runtime compatibility probe for DSH releases.
 *
 * Exact version pins break every Desktop auto-update (for example rc.3 -> rc.5)
 * even when the Session/Storage APIs this bundle uses are unchanged. Probe the
 * APIs that are actually required instead: known-tested versions load quietly;
 * unknown versions load with a warning only when every required API is present;
 * a missing API rejects the bundle with a precise list.
 */
export const testedVersions = new Set(['0.2.2-rc.3', '0.2.2-rc.5'])

export interface CompatibilityProbe {
  version: string
  session: { Session?: unknown; SESSION_FORMAT_VERSION?: unknown }
  storageDomain: { defineDomain?: unknown; domainTable?: unknown }
  schema: { object?: unknown }
  zod: { object?: unknown }
}

export type CompatibilityResult =
  | { ok: true; version: string; tested: boolean; missing: [] }
  | { ok: false; version: string; tested: boolean; missing: string[] }

function callable(value: unknown): boolean {
  return typeof value === 'function'
}

export function assessDshCompatibility(probe: CompatibilityProbe): CompatibilityResult {
  const missing: string[] = []
  const sessionCreate = (probe.session.Session as { create?: unknown } | undefined)?.create
  if (!callable(sessionCreate)) missing.push('Session.create')
  if (typeof probe.session.SESSION_FORMAT_VERSION !== 'number') missing.push('SESSION_FORMAT_VERSION')
  if (!callable(probe.storageDomain.defineDomain)) missing.push('storageDomain.defineDomain')
  if (!callable(probe.storageDomain.domainTable)) missing.push('storageDomain.domainTable')
  if (!callable(probe.schema.object)) missing.push('schemastery.object')
  if (!callable(probe.zod.object)) missing.push('zod.object')
  const tested = testedVersions.has(probe.version)
  if (missing.length) return { ok: false, version: probe.version, tested, missing }
  return { ok: true, version: probe.version, tested, missing: [] }
}
