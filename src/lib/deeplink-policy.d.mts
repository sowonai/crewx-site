export type DeepLinkRouteDescriptor =
  | {kind: 'received'}
  | {kind: 'market-item'; slug: string};

export type ViewerPlatform = 'windows' | 'phone' | 'other';

export type MarketAvailabilityStatus =
  | 'available'
  | 'stale'
  | 'stale_expired'
  | 'unavailable'
  | 'ineligible';

export interface MarketAvailabilityRecord {
  status: MarketAvailabilityStatus;
  reason: string;
  lastVerifiedAt: string | null;
  staleSince: string | null;
  publicFacts?: {
    slug: string;
    displayName: string;
    author: string | null;
  };
}

export interface ReleaseGateResult {
  released: boolean;
  minimumWindowsVersion: string | null;
  reason: 'unconfigured_until_release' | 'released';
}

export type DesktopLaunchMode =
  | 'windows_launch'
  | 'windows_unreleased_instructions'
  | 'phone_copy'
  | 'other_desktop_instructions'
  | 'market_unavailable';

export interface DesktopLaunchDecision {
  canLaunchDesktop: boolean;
  mode: DesktopLaunchMode;
  minimumWindowsVersion: string | null;
}

export interface CuratedMarketAppEntry {
  slug: string;
  name: string;
  author: string | null;
  description: {
    en: string;
    ko: string;
  };
  availability: MarketAvailabilityRecord;
}

export interface DeepLinkConfig {
  checkedAt: string;
  marketplaceUrl: string;
  routes: {
    received: {
      minimumWindowsVersion: string | null;
    };
    marketItem: {
      minimumWindowsVersion: string | null;
    };
  };
  marketApps: Record<string, CuratedMarketAppEntry>;
}

export const SLUG_RE: RegExp;
export const STABLE_SEMVER_RE: RegExp;
export const STALE_MAX_AGE_MS: number;
export const SITE_ORIGIN: string;

export class DeepLinkConfigError extends Error {}

export function parseStableSemver(version: unknown): {major: number; minor: number; patch: number} | null;
export function compareStableSemver(a: string, b: string): number;
export function isValidMarketSlug(slug: unknown): slug is string;
export function buildFixedDesktopUri(route: DeepLinkRouteDescriptor): string;
export function buildCanonicalPageUrl(args: {
  locale: 'en' | 'ko';
  pagePath: string;
  siteOrigin?: string;
}): string;
export function detectViewerPlatform(nav: unknown): ViewerPlatform;
export function resolveReleaseGate(args: {
  minimumWindowsVersion: string | null | undefined;
  manifestStableVersion: string | null | undefined;
  allowUnreleasedFixture?: boolean;
}): ReleaseGateResult;
export function evaluateCatalogItemPayload(
  expectedSlug: string,
  payload: unknown,
): {
  eligible: boolean;
  status: MarketAvailabilityStatus;
  reason: string;
  publicFacts?: {slug: string; displayName: string; author: string | null};
};
export function transitionMarketAvailability(args: {
  expectedSlug: string;
  previousAvailability: MarketAvailabilityRecord | null | undefined;
  checkOutcome:
    | {kind: 'http'; httpStatus: number; body: unknown}
    | {kind: 'transient'; reason?: string};
  nowIso: string;
  maxStaleMs?: number;
}): MarketAvailabilityRecord;
export function checkMarketAppAvailability(args: {
  slug: string;
  marketplaceUrl?: string;
  previousAvailability?: MarketAvailabilityRecord | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  nowIso?: string;
  maxStaleMs?: number;
}): Promise<MarketAvailabilityRecord>;
export function resolveDesktopLaunchDecision(args: {
  routeKind: 'received' | 'market-item';
  platform: ViewerPlatform;
  releaseGate: ReleaseGateResult;
  marketAvailability?: MarketAvailabilityRecord | null;
  nowMs?: number;
  maxStaleMs?: number;
}): DesktopLaunchDecision;
export function validateDeepLinkConfig(
  config: unknown,
  downloadManifest: unknown,
  options?: {allowUnreleasedFixture?: boolean},
): {receivedGate: ReleaseGateResult; marketGate: ReleaseGateResult};
