/**
 * Pure policy and availability verifier for CrewX desktop deep-link landing pages
 * (/open/received/ and /market/<slug>/).
 *
 * Keeps release-gating and Marketplace availability rules deterministic,
 * dependency-free, and directly testable under `node --test`:
 *
 * 1. Minimum version is an explicit checked release input. It is never guessed:
 *    - null / unconfigured -> desktop launch button is disabled (instructions only).
 *    - configured X.Y.Z -> must match strict stable semver AND be <= the verified
 *      stable Windows release in data/download-manifest.json (unless an explicit
 *      test fixture overrides it).
 * 2. Curated public free App availability (DESIGN.md D11):
 *    - Only curated slugs with `^[a-z0-9_-]{1,80}$` are accepted.
 *    - HTTP 404 -> unavailable immediately (button removed).
 *    - Non-App (`type !== 'app'`), paid/private (`accessPolicy !== 'public'`,
 *      `price > 0`, `entitlement.required === true`), or inactive
 *      (`distributionStatus` present and !== 'active') -> ineligible immediately
 *      (button removed).
 *    - Timeout or HTTP 5xx -> retain prior verified availability while the outage
 *      is under 24 hours; once 24 hours have elapsed without a fresh verified 200,
 *      mark stale_expired and remove the button.
 * 3. Platform detection (DESIGN.md D12):
 *    - Positive Windows desktop only -> 'windows'.
 *    - Phone / mobile -> 'phone' (copy canonical HTTPS URL + plain guidance).
 *    - macOS, Linux, unknown UA, or SSR / JS off -> 'other' (plain instructions only).
 * 4. Destination safety:
 *    - Fixed per page (`crewx://apps/received` or `crewx://market/item?slug=<curatedSlug>`).
 *    - Browser URL query strings, hashes, and storage are never read to build or
 *      alter the deep-link URI or canonical copy URL.
 */

export const SLUG_RE = /^[a-z0-9_-]{1,80}$/;
export const STABLE_SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;
export const STALE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours (D11)
export const SITE_ORIGIN = 'https://www.crewx.dev';

export class DeepLinkConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DeepLinkConfigError';
  }
}

export function parseStableSemver(version) {
  if (typeof version !== 'string') return null;
  const m = STABLE_SEMVER_RE.exec(version.trim());
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
  };
}

export function compareStableSemver(a, b) {
  const pa = parseStableSemver(a);
  const pb = parseStableSemver(b);
  if (!pa || !pb) {
    throw new DeepLinkConfigError(`Invalid stable semver comparison: "${a}" vs "${b}"`);
  }
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  return pa.patch - pb.patch;
}

export function isValidMarketSlug(slug) {
  return typeof slug === 'string' && SLUG_RE.test(slug);
}

/**
 * Builds the exact fixed desktop URI for a static page. Never accepts raw URLs or
 * query parameters from location.search.
 */
export function buildFixedDesktopUri(route) {
  if (!route || typeof route !== 'object') {
    throw new DeepLinkConfigError('Desktop route descriptor is required');
  }
  if (route.kind === 'received') {
    return 'crewx://apps/received';
  }
  if (route.kind === 'market-item') {
    if (!isValidMarketSlug(route.slug)) {
      throw new DeepLinkConfigError(`Invalid curated market slug: "${String(route.slug)}"`);
    }
    return `crewx://market/item?slug=${route.slug}`;
  }
  throw new DeepLinkConfigError(`Unsupported desktop route kind: "${String(route.kind)}"`);
}

/**
 * Builds the canonical HTTPS page URL for phone copy / link previews.
 * Ignores any runtime query string or hash completely.
 */
export function buildCanonicalPageUrl({ locale, pagePath, siteOrigin = SITE_ORIGIN }) {
  const cleanOrigin = String(siteOrigin || SITE_ORIGIN).replace(/\/+$/, '');
  const normalizedPath = `/${String(pagePath || '').replace(/^\/+|\/+$/g, '')}/`;
  const prefix = locale === 'ko' ? '/ko' : '';
  return `${cleanOrigin}${prefix}${normalizedPath}`;
}

/**
 * Platform classification for D12:
 * - 'windows': positive desktop Windows (never Windows Phone / mobile UA).
 * - 'phone': Android, iPhone, iPod, mobile UA, or userAgentData.mobile === true.
 * - 'other': macOS, Linux, iPad desktop-class / tablet / unknown / SSR / JS disabled.
 */
export function detectViewerPlatform(nav) {
  if (!nav || typeof nav !== 'object') return 'other';
  const ua = typeof nav.userAgent === 'string' ? nav.userAgent : '';
  const uaData = nav.userAgentData && typeof nav.userAgentData === 'object' ? nav.userAgentData : null;
  const platformHint = typeof uaData?.platform === 'string' && uaData.platform.length > 0
    ? uaData.platform
    : typeof nav.platform === 'string'
      ? nav.platform
      : '';

  if (
    uaData?.mobile === true ||
    /Android|iPhone|iPod|Windows Phone|IEMobile|Opera Mini|Mobile/i.test(ua) ||
    /iPad/i.test(ua)
  ) {
    return 'phone';
  }

  const p = platformHint.toLowerCase();
  const uaLower = ua.toLowerCase();

  // Reject non-Windows hints even if UA string contains tricky tokens.
  if (p.includes('mac') || p.includes('linux') || p.includes('iphone') || p.includes('ipad') || p.includes('android')) {
    if (p.includes('iphone') || p.includes('ipad') || p.includes('android')) return 'phone';
    return 'other';
  }

  const positiveWindowsPlatform = p.startsWith('win');
  const positiveWindowsUa = /\bwindows nt\b/i.test(ua) && !/macintosh|linux|android|iphone|ipad/i.test(uaLower);

  if (positiveWindowsPlatform || positiveWindowsUa) {
    return 'windows';
  }

  return 'other';
}

/**
 * Validates a route's minimumWindowsVersion against data/download-manifest.json.
 * - null -> valid, unconfigured (launchEnabled = false; production build shows instructions only).
 * - string -> must be strict stable semver X.Y.Z AND download-manifest.json must have a
 *   verified stable Windows release whose version >= minimumWindowsVersion (unless
 *   allowUnreleasedFixture === true for explicit unit/render fixtures).
 */
export function resolveReleaseGate({
  minimumWindowsVersion,
  manifestStableVersion,
  allowUnreleasedFixture = false,
}) {
  if (minimumWindowsVersion === null || minimumWindowsVersion === undefined) {
    return {
      released: false,
      minimumWindowsVersion: null,
      reason: 'unconfigured_until_release',
    };
  }

  if (typeof minimumWindowsVersion !== 'string' || !parseStableSemver(minimumWindowsVersion)) {
    throw new DeepLinkConfigError(
      `minimumWindowsVersion must be null or strict stable semver "X.Y.Z", got ${JSON.stringify(minimumWindowsVersion)}`
    );
  }

  if (!allowUnreleasedFixture) {
    if (typeof manifestStableVersion !== 'string' || !parseStableSemver(manifestStableVersion)) {
      throw new DeepLinkConfigError(
        `Cannot enable minimumWindowsVersion "${minimumWindowsVersion}" without a verified stable Windows release in download-manifest.json`
      );
    }
    if (compareStableSemver(minimumWindowsVersion, manifestStableVersion) > 0) {
      throw new DeepLinkConfigError(
        `minimumWindowsVersion "${minimumWindowsVersion}" is newer than the current verified stable Windows release "${manifestStableVersion}" in download-manifest.json — never invent or advertise an unreleased minimum version`
      );
    }
  }

  return {
    released: true,
    minimumWindowsVersion: minimumWindowsVersion.trim(),
    reason: 'released',
  };
}

/**
 * Inspects a single Marketplace CATALOG.GET JSON payload (`GET /api/v1/catalog/:slug`)
 * and verifies that the item is a public, active, free App matching the expected slug.
 */
export function evaluateCatalogItemPayload(expectedSlug, payload) {
  if (!isValidMarketSlug(expectedSlug)) {
    return { eligible: false, status: 'ineligible', reason: 'invalid_expected_slug' };
  }
  if (!payload || typeof payload !== 'object' || payload.success !== true || !payload.data || typeof payload.data !== 'object') {
    return { eligible: false, status: 'ineligible', reason: 'malformed_payload' };
  }

  const item = payload.data;
  if (item.slug !== expectedSlug) {
    return { eligible: false, status: 'ineligible', reason: 'slug_mismatch' };
  }
  if (item.type !== 'app') {
    return { eligible: false, status: 'ineligible', reason: 'not_an_app' };
  }
  if (item.accessPolicy !== 'public') {
    return { eligible: false, status: 'ineligible', reason: 'not_public' };
  }
  if (typeof item.price === 'number' && item.price > 0) {
    return { eligible: false, status: 'ineligible', reason: 'paid_price' };
  }
  if (item.entitlement && typeof item.entitlement === 'object' && item.entitlement.required === true) {
    return { eligible: false, status: 'ineligible', reason: 'paid_entitlement_required' };
  }
  if (item.scopedSharing === true) {
    return { eligible: false, status: 'ineligible', reason: 'scoped_sharing' };
  }
  // When M1 or catalog item includes distributionStatus / reviewStatus, enforce active + approved.
  if (typeof item.distributionStatus === 'string' && item.distributionStatus !== 'active') {
    return { eligible: false, status: 'unavailable', reason: 'distribution_inactive' };
  }
  if (typeof item.reviewStatus === 'string' && item.reviewStatus !== 'approved') {
    return { eligible: false, status: 'unavailable', reason: 'review_not_approved' };
  }

  return {
    eligible: true,
    status: 'available',
    reason: 'verified',
    publicFacts: {
      slug: item.slug,
      displayName: typeof item.displayName === 'string' && item.displayName.trim() ? item.displayName.trim() : item.name,
      author: typeof item.author === 'string' && item.author.trim() ? item.author.trim() : null,
    },
  };
}

/**
 * Evaluates a live Marketplace check outcome (HTTP response or network timeout/error)
 * together with the previously recorded availability state to enforce D11:
 * - 200 + public active free App -> available (resets staleSince, updates lastVerifiedAt)
 * - 404 -> unavailable immediately (button removed)
 * - 200 + paid / non-App / slug mismatch / inactive -> ineligible immediately (button removed)
 * - 4xx (other than 404, e.g. 401/403/410) -> unavailable immediately (button removed)
 * - timeout / network error / 5xx -> keep available ONLY if previous state was available
 *   (or stale) AND (now - staleStart) < maxStaleMs (24h). Otherwise -> stale_expired (button removed).
 */
export function transitionMarketAvailability({
  expectedSlug,
  previousAvailability,
  checkOutcome,
  nowIso,
  maxStaleMs = STALE_MAX_AGE_MS,
}) {
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(nowMs)) {
    throw new DeepLinkConfigError(`Invalid timestamp nowIso: ${JSON.stringify(nowIso)}`);
  }

  if (checkOutcome.kind === 'http') {
    const { httpStatus, body } = checkOutcome;
    if (httpStatus === 200) {
      const evaluated = evaluateCatalogItemPayload(expectedSlug, body);
      if (evaluated.eligible) {
        return {
          status: 'available',
          reason: 'verified',
          lastVerifiedAt: new Date(nowMs).toISOString(),
          staleSince: null,
          publicFacts: evaluated.publicFacts,
        };
      }
      return {
        status: evaluated.status,
        reason: evaluated.reason,
        lastVerifiedAt: previousAvailability?.lastVerifiedAt ?? null,
        staleSince: null,
      };
    }

    if (httpStatus === 404 || httpStatus === 410) {
      return {
        status: 'unavailable',
        reason: `http_${httpStatus}`,
        lastVerifiedAt: previousAvailability?.lastVerifiedAt ?? null,
        staleSince: null,
      };
    }

    if (httpStatus >= 400 && httpStatus < 500) {
      return {
        status: 'unavailable',
        reason: `http_${httpStatus}`,
        lastVerifiedAt: previousAvailability?.lastVerifiedAt ?? null,
        staleSince: null,
      };
    }
    // 5xx falls through to transient error handling below.
  }

  // Transient failure: timeout, network error, or HTTP 5xx.
  const transientReason =
    checkOutcome.kind === 'http'
      ? `http_${checkOutcome.httpStatus}`
      : checkOutcome.reason || 'network_or_timeout';

  const prevStatus = previousAvailability?.status;
  const wasUsable = prevStatus === 'available' || prevStatus === 'stale';
  const lastVerifiedMs = previousAvailability?.lastVerifiedAt
    ? Date.parse(previousAvailability.lastVerifiedAt)
    : Number.NaN;
  const existingStaleMs = previousAvailability?.staleSince
    ? Date.parse(previousAvailability.staleSince)
    : Number.NaN;

  // Stale window starts when the transient outage is first observed (or from lastVerifiedAt if older).
  const anchorMs = !Number.isNaN(existingStaleMs)
    ? existingStaleMs
    : !Number.isNaN(lastVerifiedMs)
      ? lastVerifiedMs
      : Number.NaN;

  if (wasUsable && !Number.isNaN(anchorMs) && nowMs - anchorMs < maxStaleMs) {
    return {
      status: 'stale',
      reason: transientReason,
      lastVerifiedAt: previousAvailability.lastVerifiedAt,
      staleSince: !Number.isNaN(existingStaleMs)
        ? previousAvailability.staleSince
        : new Date(nowMs).toISOString(),
    };
  }

  return {
    status: 'stale_expired',
    reason: transientReason,
    lastVerifiedAt: previousAvailability?.lastVerifiedAt ?? null,
    staleSince: !Number.isNaN(existingStaleMs)
      ? previousAvailability.staleSince
      : !Number.isNaN(lastVerifiedMs)
        ? previousAvailability.lastVerifiedAt
        : new Date(nowMs).toISOString(),
  };
}

/**
 * Checks a single curated slug against the Marketplace CATALOG.GET endpoint.
 */
export async function checkMarketAppAvailability({
  slug,
  marketplaceUrl = 'https://market.sowonai.com',
  previousAvailability = null,
  fetchImpl = fetch,
  timeoutMs = 10_000,
  nowIso = new Date().toISOString(),
  maxStaleMs = STALE_MAX_AGE_MS,
}) {
  if (!isValidMarketSlug(slug)) {
    throw new DeepLinkConfigError(`Invalid slug "${String(slug)}"`);
  }
  const baseUrl = String(marketplaceUrl).replace(/\/+$/, '');
  const endpoint = `${baseUrl}/api/v1/catalog/${encodeURIComponent(slug)}`;

  let checkOutcome;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    let body = null;
    if (res.status === 200) {
      try {
        body = await res.json();
      } catch {
        checkOutcome = { kind: 'transient', reason: 'invalid_json_200' };
      }
    }
    if (!checkOutcome) {
      checkOutcome = { kind: 'http', httpStatus: res.status, body };
    }
  } catch (err) {
    const isAbort = err && (err.name === 'AbortError' || /abort|timeout/i.test(String(err.message || err)));
    checkOutcome = { kind: 'transient', reason: isAbort ? 'timeout' : 'network_error' };
  } finally {
    clearTimeout(timer);
  }

  return transitionMarketAvailability({
    expectedSlug: slug,
    previousAvailability,
    checkOutcome,
    nowIso,
    maxStaleMs,
  });
}

/**
 * Evaluates whether the desktop launch button (`crewx://...`) is allowed to render
 * on the client given platform, release gate, market availability, and freshness at view time.
 *
 * Also enforces a static-snapshot freshness ceiling: if a static build has not been
 * re-verified within `maxBuildSnapshotAgeMs` when already in `stale` state, fail closed.
 */
export function resolveDesktopLaunchDecision({
  routeKind,
  platform,
  releaseGate,
  marketAvailability = null,
  nowMs = Date.now(),
  maxStaleMs = STALE_MAX_AGE_MS,
}) {
  // 1. If a market item is unavailable, ineligible, or stale_expired, button is never shown.
  if (routeKind === 'market-item') {
    const status = marketAvailability?.status;
    const usable = status === 'available' || status === 'stale';
    if (!usable) {
      return {
        canLaunchDesktop: false,
        mode: 'market_unavailable',
        minimumWindowsVersion: releaseGate.minimumWindowsVersion,
      };
    }
    if (status === 'stale') {
      const staleAnchor = Date.parse(marketAvailability.staleSince || marketAvailability.lastVerifiedAt || '');
      if (Number.isNaN(staleAnchor) || nowMs - staleAnchor >= maxStaleMs) {
        return {
          canLaunchDesktop: false,
          mode: 'market_unavailable',
          minimumWindowsVersion: releaseGate.minimumWindowsVersion,
        };
      }
    }
  }

  // 2. Phone always shows canonical HTTPS copy + plain computer guidance (never a dead PC launch or PC installer CTA).
  if (platform === 'phone') {
    return {
      canLaunchDesktop: false,
      mode: 'phone_copy',
      minimumWindowsVersion: releaseGate.minimumWindowsVersion,
    };
  }

  // 3. Non-Windows / unknown / SSR / JS-off always shows plain manual instructions.
  if (platform !== 'windows') {
    return {
      canLaunchDesktop: false,
      mode: 'other_desktop_instructions',
      minimumWindowsVersion: releaseGate.minimumWindowsVersion,
    };
  }

  // 4. Windows desktop, but the deep-link feature has no released minimum version configured yet.
  if (!releaseGate.released) {
    return {
      canLaunchDesktop: false,
      mode: 'windows_unreleased_instructions',
      minimumWindowsVersion: null,
    };
  }

  // 5. Positive Windows desktop + verified released minimum version + active free App.
  return {
    canLaunchDesktop: true,
    mode: 'windows_launch',
    minimumWindowsVersion: releaseGate.minimumWindowsVersion,
  };
}

/**
 * Validates the full data/deeplink-config.json object against data/download-manifest.json.
 * Throws DeepLinkConfigError on any invalid semver, unreleased minimum version, or malformed entry.
 */
export function validateDeepLinkConfig(config, downloadManifest, options = {}) {
  if (!config || typeof config !== 'object') {
    throw new DeepLinkConfigError('deeplink-config.json must be a JSON object');
  }
  const manifestStableVersion = downloadManifest?.stable?.version ?? null;
  const allowUnreleasedFixture = Boolean(options.allowUnreleasedFixture);

  const receivedMin = config.routes?.received?.minimumWindowsVersion ?? null;
  const marketMin = config.routes?.marketItem?.minimumWindowsVersion ?? null;

  const receivedGate = resolveReleaseGate({
    minimumWindowsVersion: receivedMin,
    manifestStableVersion,
    allowUnreleasedFixture,
  });
  const marketGate = resolveReleaseGate({
    minimumWindowsVersion: marketMin,
    manifestStableVersion,
    allowUnreleasedFixture,
  });

  const marketApps = config.marketApps;
  if (!marketApps || typeof marketApps !== 'object') {
    throw new DeepLinkConfigError('deeplink-config.json must define marketApps');
  }

  for (const [key, entry] of Object.entries(marketApps)) {
    if (!isValidMarketSlug(key) || entry?.slug !== key) {
      throw new DeepLinkConfigError(`Invalid marketApps entry key/slug "${key}"`);
    }
    if (typeof entry.name !== 'string' || !entry.name.trim()) {
      throw new DeepLinkConfigError(`marketApps["${key}"].name must be a non-empty plain string`);
    }
    if (/<[a-z!/]/i.test(entry.name) || /<[a-z!/]/i.test(entry.description?.en || '') || /<[a-z!/]/i.test(entry.description?.ko || '')) {
      throw new DeepLinkConfigError(`marketApps["${key}"] must contain plain text only, never HTML`);
    }
    if (
      typeof entry.description?.en !== 'string' ||
      !entry.description.en.trim() ||
      typeof entry.description?.ko !== 'string' ||
      !entry.description.ko.trim()
    ) {
      throw new DeepLinkConfigError(`marketApps["${key}"].description must provide plain en and ko strings`);
    }
    const status = entry.availability?.status;
    if (!['available', 'stale', 'stale_expired', 'unavailable', 'ineligible'].includes(status)) {
      throw new DeepLinkConfigError(`marketApps["${key}"].availability.status is invalid: ${JSON.stringify(status)}`);
    }
  }

  return { receivedGate, marketGate };
}
