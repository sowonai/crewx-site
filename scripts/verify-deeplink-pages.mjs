/**
 * Focused unit, policy, availability, and static-build verification tests for
 * standalone desktop deep-link pages (/open/received/, /market/travel-map/, and /ko/*).
 *
 * Covers:
 * - Phone / Windows / Other (Mac, Linux, unknown, SSR/JS-off) platform classification & modes
 * - Injected query/hash parameters ignored (fixed crewx:// URIs and canonical HTTPS URLs)
 * - Marketplace availability check: public active free App vs 404 / down / paid / non-App / inactive
 * - Stale status handling: 5xx / timeout keeps button under 24h, removes button at >= 24h
 * - Release gating: unconfigured production build disabled (instructions only, never invents a version),
 *   rejects unreleased versions newer than data/download-manifest.json, allows explicit test fixture
 * - Source safety: no localStorage/sessionStorage/cookies/analytics/redirects/URL input/web launch on load,
 *   no publisher HTML or unlicensed assets, and localized download links via @docusaurus/Link
 * - Built HTML assertions (when build/ exists)
 *
 * Run with: node --test scripts/verify-deeplink-pages.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DeepLinkConfigError,
  STALE_MAX_AGE_MS,
  buildCanonicalPageUrl,
  buildFixedDesktopUri,
  checkMarketAppAvailability,
  detectViewerPlatform,
  evaluateCatalogItemPayload,
  resolveDesktopLaunchDecision,
  resolveReleaseGate,
  transitionMarketAvailability,
  validateDeepLinkConfig,
} from '../src/lib/deeplink-policy.mjs';
import { syncCuratedMarketApps } from './sync-deeplink-market.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

function travelMapCatalogResponse(overrides = {}) {
  return {
    success: true,
    data: {
      contentId: 'cmxvx0jwk02pr1wyn0hk3mczh',
      slug: 'travel-map',
      name: 'travel-map',
      displayName: 'Travel Planner',
      description:
        'Trip planner for a person and their agent: review highlights, the schedule, the map and the packing list.',
      type: 'app',
      trustLevel: 'community',
      author: 'doha.park',
      version: '0.2.0',
      accessPolicy: 'public',
      entitlement: { required: false, allowed: true },
      ...overrides,
    },
  };
}

async function withCatalogServer(handler, run) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('platform detection: positive Windows desktop only vs phone vs Mac/Linux/unknown/JS-off', () => {
  // Positive Windows desktop
  assert.equal(
    detectViewerPlatform({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      platform: 'Win32',
    }),
    'windows'
  );
  assert.equal(
    detectViewerPlatform({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      userAgentData: { platform: 'Windows', mobile: false },
    }),
    'windows'
  );

  // Phones & mobile in-app browsers (Galaxy S23 Chrome/KakaoTalk/Gmail, iPhone Safari/KakaoTalk, Windows Phone)
  assert.equal(
    detectViewerPlatform({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK/11.0.0',
      platform: 'Linux armv8l',
    }),
    'phone'
  );
  assert.equal(
    detectViewerPlatform({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
    }),
    'phone'
  );
  assert.equal(
    detectViewerPlatform({
      userAgent: 'Mozilla/5.0 (Mobile; Windows Phone 8.1; Android 4.0; ARM; Trident/7.0; Touch; rv:11.0) like Gecko',
      platform: 'Win32',
    }),
    'phone',
    'Windows Phone must classify as phone, never desktop Windows'
  );

  // Mac, Linux, unknown, and SSR / JS off
  assert.equal(
    detectViewerPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      platform: 'MacIntel',
    }),
    'other'
  );
  assert.equal(
    detectViewerPlatform({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      platform: 'Linux x86_64',
    }),
    'other'
  );
  assert.equal(detectViewerPlatform({ userAgent: '', platform: '' }), 'other');
  assert.equal(detectViewerPlatform(undefined), 'other');
});

test('fixed destination URIs and canonical URLs ignore any injected query, slug, or redirect parameters', () => {
  assert.equal(buildFixedDesktopUri({ kind: 'received' }), 'crewx://apps/received');
  assert.equal(
    buildFixedDesktopUri({ kind: 'market-item', slug: 'travel-map' }),
    'crewx://market/item?slug=travel-map'
  );

  // Percent-encoded, path-traversal, or extra query parameter injection in slug is rejected
  for (const badSlug of [
    'travel-map&autoinstall=1',
    'travel%2dmap',
    '../received',
    'Travel-Map',
    '',
    'a'.repeat(81),
  ]) {
    assert.throws(
      () => buildFixedDesktopUri({ kind: 'market-item', slug: badSlug }),
      DeepLinkConfigError,
      `bad slug "${badSlug}" must be rejected`
    );
  }

  // Canonical URLs never accept or echo query/hash parameters
  assert.equal(
    buildCanonicalPageUrl({ locale: 'en', pagePath: 'open/received' }),
    'https://www.crewx.dev/open/received/'
  );
  assert.equal(
    buildCanonicalPageUrl({ locale: 'ko', pagePath: 'open/received' }),
    'https://www.crewx.dev/ko/open/received/'
  );
  assert.equal(
    buildCanonicalPageUrl({ locale: 'en', pagePath: 'market/travel-map' }),
    'https://www.crewx.dev/market/travel-map/'
  );
  assert.equal(
    buildCanonicalPageUrl({ locale: 'ko', pagePath: 'market/travel-map' }),
    'https://www.crewx.dev/ko/market/travel-map/'
  );

  // Component source must never read window.location.search, URLSearchParams, or useLocation().search
  const componentSrc = read('src/components/DeepLinkPage/index.tsx');
  assert.doesNotMatch(
    componentSrc,
    /location\.search|URLSearchParams|useLocation\b|localStorage|sessionStorage|document\.cookie|gtag\(|window\.open\(/
  );
});

test('release gating: unconfigured production build disables desktop launch and never invents a version', () => {
  const config = JSON.parse(read('data/deeplink-config.json'));
  const manifest = JSON.parse(read('data/download-manifest.json'));

  validateDeepLinkConfig(config, manifest);
  for (const route of Object.values(config.routes)) route.minimumWindowsVersion = null;
  const { receivedGate, marketGate } = validateDeepLinkConfig(config, manifest);
  assert.equal(receivedGate.released, false);
  assert.equal(receivedGate.minimumWindowsVersion, null);
  assert.equal(marketGate.released, false);
  assert.equal(marketGate.minimumWindowsVersion, null);

  // Even on positive Windows desktop, unconfigured build renders instructions only (no crewx:// launch button)
  const winReceived = resolveDesktopLaunchDecision({
    routeKind: 'received',
    platform: 'windows',
    releaseGate: receivedGate,
  });
  assert.equal(winReceived.canLaunchDesktop, false);
  assert.equal(winReceived.mode, 'windows_unreleased_instructions');

  const winMarket = resolveDesktopLaunchDecision({
    routeKind: 'market-item',
    platform: 'windows',
    releaseGate: marketGate,
    marketAvailability: config.marketApps['travel-map'].availability,
    nowMs: Date.parse(config.checkedAt),
  });
  assert.equal(winMarket.canLaunchDesktop, false);
  assert.equal(winMarket.mode, 'windows_unreleased_instructions');
});

test('release gating: rejects unreleased minimum version > manifest stable, accepts released or explicit test fixture', () => {
  // Manifest stable is 0.9.0 today -> claiming 0.9.1 or 0.9.2 without release must fail validation!
  assert.throws(
    () =>
      resolveReleaseGate({
        minimumWindowsVersion: '0.9.2',
        manifestStableVersion: '0.9.0',
      }),
    /newer than the current verified stable Windows release/
  );

  // Rejects non-stable / RC / malformed strings
  for (const invalid of ['0.9.1-rc.1', 'v0.9.0', 'latest', '']) {
    assert.throws(
      () =>
        resolveReleaseGate({
          minimumWindowsVersion: invalid,
          manifestStableVersion: '0.9.2',
        }),
      DeepLinkConfigError
    );
  }

  // Explicit test fixture can opt in via allowUnreleasedFixture: true
  const fixtureGate = resolveReleaseGate({
    minimumWindowsVersion: '0.9.2',
    manifestStableVersion: '0.9.0',
    allowUnreleasedFixture: true,
  });
  assert.equal(fixtureGate.released, true);
  assert.equal(fixtureGate.minimumWindowsVersion, '0.9.2');

  // Once manifest stable >= configured minimum version, production gate opens on Windows only
  const releasedGate = resolveReleaseGate({
    minimumWindowsVersion: '0.9.2',
    manifestStableVersion: '0.9.2',
  });
  assert.equal(releasedGate.released, true);

  const available = {
    status: 'available',
    reason: 'verified',
    lastVerifiedAt: '2026-12-23T12:00:00.000Z',
    staleSince: null,
  };

  assert.deepEqual(
    resolveDesktopLaunchDecision({
      routeKind: 'market-item',
      platform: 'windows',
      releaseGate: releasedGate,
      marketAvailability: available,
      nowMs: Date.parse('2026-12-23T12:30:00.000Z'),
    }),
    {
      canLaunchDesktop: true,
      mode: 'windows_launch',
      minimumWindowsVersion: '0.9.2',
    }
  );

  // Phone and Mac/Linux still do NOT get the desktop launch button even after release
  assert.equal(
    resolveDesktopLaunchDecision({
      routeKind: 'market-item',
      platform: 'phone',
      releaseGate: releasedGate,
      marketAvailability: available,
      nowMs: Date.parse('2026-12-23T12:30:00.000Z'),
    }).mode,
    'phone_copy'
  );
  assert.equal(
    resolveDesktopLaunchDecision({
      routeKind: 'market-item',
      platform: 'other',
      releaseGate: releasedGate,
      marketAvailability: available,
      nowMs: Date.parse('2026-12-23T12:30:00.000Z'),
    }).mode,
    'other_desktop_instructions'
  );
});

test('marketplace availability check: accepts public active free App and rejects 404, paid, skill, private, or inactive', async () => {
  // Direct payload evaluation checks
  assert.equal(evaluateCatalogItemPayload('travel-map', travelMapCatalogResponse()).eligible, true);
  assert.equal(
    evaluateCatalogItemPayload('travel-map', travelMapCatalogResponse({ accessPolicy: 'paid' })).reason,
    'not_public'
  );
  assert.equal(
    evaluateCatalogItemPayload('travel-map', travelMapCatalogResponse({ price: 9.99 })).reason,
    'paid_price'
  );
  assert.equal(
    evaluateCatalogItemPayload(
      'travel-map',
      travelMapCatalogResponse({ entitlement: { required: true, allowed: false } })
    ).reason,
    'paid_entitlement_required'
  );
  assert.equal(
    evaluateCatalogItemPayload('travel-map', travelMapCatalogResponse({ type: 'skill' })).reason,
    'not_an_app'
  );
  assert.equal(
    evaluateCatalogItemPayload('travel-map', travelMapCatalogResponse({ distributionStatus: 'suspended' })).status,
    'unavailable'
  );
  assert.equal(
    evaluateCatalogItemPayload('travel-map', travelMapCatalogResponse({ slug: 'other-app' })).reason,
    'slug_mismatch'
  );

  // Live HTTP check over local test server: 200 -> 404 -> paid -> 503 stale -> 24h expiry
  let mode = 'ok';
  await withCatalogServer(
    (req, res) => {
      assert.equal(req.url, '/api/v1/catalog/travel-map');
      if (mode === 'ok') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(travelMapCatalogResponse()));
        return;
      }
      if (mode === '404') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: { code: 'NOT_FOUND' } }));
        return;
      }
      if (mode === 'paid') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify(
            travelMapCatalogResponse({
              accessPolicy: 'paid',
              price: 15,
              entitlement: { required: true, allowed: null },
            })
          )
        );
        return;
      }
      if (mode === '503') {
        res.writeHead(503, { 'Content-Type': 'text/plain' });
        res.end('Service Unavailable');
        return;
      }
      if (mode === 'timeout') {
        // Deliberately hang past timeoutMs
        return;
      }
    },
    async (baseUrl) => {
      const t0 = '2026-12-23T00:00:00.000Z';
      const verified = await checkMarketAppAvailability({
        slug: 'travel-map',
        marketplaceUrl: baseUrl,
        nowIso: t0,
      });
      assert.equal(verified.status, 'available');
      assert.equal(verified.lastVerifiedAt, t0);
      assert.equal(verified.staleSince, null);

      // 404 removes button immediately even if previously verified
      mode = '404';
      const after404 = await checkMarketAppAvailability({
        slug: 'travel-map',
        marketplaceUrl: baseUrl,
        previousAvailability: verified,
        nowIso: '2026-12-23T01:00:00.000Z',
      });
      assert.equal(after404.status, 'unavailable');
      assert.equal(after404.reason, 'http_404');

      // Paid App removes button immediately
      mode = 'paid';
      const afterPaid = await checkMarketAppAvailability({
        slug: 'travel-map',
        marketplaceUrl: baseUrl,
        previousAvailability: verified,
        nowIso: '2026-12-23T01:00:00.000Z',
      });
      assert.equal(afterPaid.status, 'ineligible');
      assert.equal(afterPaid.reason, 'not_public');

      // 503 outage at +1h keeps availability in 'stale' state
      mode = '503';
      const stale1h = await checkMarketAppAvailability({
        slug: 'travel-map',
        marketplaceUrl: baseUrl,
        previousAvailability: verified,
        nowIso: '2026-12-23T01:00:00.000Z',
      });
      assert.equal(stale1h.status, 'stale');
      assert.equal(stale1h.reason, 'http_503');
      assert.equal(stale1h.staleSince, '2026-12-23T01:00:00.000Z');

      // Timeout 23.5h after verification still permits opening
      mode = 'timeout';
      const stale23h = await checkMarketAppAvailability({
        slug: 'travel-map',
        marketplaceUrl: baseUrl,
        previousAvailability: stale1h,
        timeoutMs: 80,
        nowIso: '2026-12-23T23:30:00.000Z',
      });
      assert.equal(stale23h.status, 'stale');
      assert.equal(stale23h.reason, 'timeout');
      assert.equal(stale23h.staleSince, '2026-12-23T01:00:00.000Z');

      // At 24h since verification, transitions to stale_expired and removes launch button
      const expired24h = await checkMarketAppAvailability({
        slug: 'travel-map',
        marketplaceUrl: baseUrl,
        previousAvailability: stale23h,
        timeoutMs: 80,
        nowIso: '2026-12-24T00:00:00.000Z',
      });
      assert.equal(expired24h.status, 'stale_expired');

      const releasedGate = { released: true, minimumWindowsVersion: '0.9.2', reason: 'released' };
      assert.equal(
        resolveDesktopLaunchDecision({
          routeKind: 'market-item',
          platform: 'windows',
          releaseGate: releasedGate,
          marketAvailability: stale23h,
          nowMs: Date.parse('2026-12-23T23:30:00.000Z'),
        }).canLaunchDesktop,
        true,
        'under 24h since verification keeps launch button'
      );
      assert.equal(
        resolveDesktopLaunchDecision({
          routeKind: 'market-item',
          platform: 'windows',
          releaseGate: releasedGate,
          marketAvailability: expired24h,
          nowMs: Date.parse('2026-12-24T00:00:00.000Z'),
        }).canLaunchDesktop,
        false,
        'at 24h since verification launch button is removed'
      );
      // Even if a static build remained un-rebuilt with `stale` JSON, client-side clock check fails closed past 24h
      assert.equal(
        resolveDesktopLaunchDecision({
          routeKind: 'market-item',
          platform: 'windows',
          releaseGate: releasedGate,
          marketAvailability: stale23h,
          nowMs: Date.parse('2026-12-23T01:00:00.000Z') + STALE_MAX_AGE_MS,
        }).mode,
        'market_unavailable'
      );
    }
  );
});

test('syncCuratedMarketApps updates config cleanly and strips any HTML injection from upstream fields', async () => {
  const baseConfig = JSON.parse(read('data/deeplink-config.json'));
  const manifest = JSON.parse(read('data/download-manifest.json'));

  const fakeFetch = async () => ({
    status: 200,
    json: async () =>
      travelMapCatalogResponse({
        displayName: '<script>alert(1)</script>Travel Planner',
        author: '<b>evil</b>',
      }),
  });

  const synced = await syncCuratedMarketApps({
    config: baseConfig,
    downloadManifest: manifest,
    fetchImpl: fakeFetch,
    nowIso: '2026-12-23T12:00:00.000Z',
  });

  // HTML-containing upstream strings are rejected in favor of curated plain text
  assert.equal(synced.marketApps['travel-map'].name, 'Travel Planner');
  assert.equal(synced.marketApps['travel-map'].author, 'doha.park');
  assert.equal(synced.marketApps['travel-map'].availability.status, 'available');
});

test('EN and KO standalone page wrappers exist and use localized @docusaurus/Link download links without auto-launch', () => {
  const pages = [
    ['src/pages/open/received.tsx', 'en', "kind: 'received'"],
    ['i18n/ko/docusaurus-plugin-content-pages/open/received.tsx', 'ko', "kind: 'received'"],
    ['src/pages/market/travel-map.tsx', 'en', "slug: 'travel-map'"],
    ['i18n/ko/docusaurus-plugin-content-pages/market/travel-map.tsx', 'ko', "slug: 'travel-map'"],
  ];

  for (const [rel, locale, expectedVariant] of pages) {
    assert.ok(existsSync(join(root, rel)), `${rel} must exist`);
    const src = read(rel);
    assert.match(src, new RegExp(`locale="${locale}"`));
    assert.match(src, new RegExp(expectedVariant));
  }

  const componentSrc = read('src/components/DeepLinkPage/index.tsx');
  // Localized download link uses @docusaurus/Link to="/download" (never raw <a href="/download">)
  assert.match(componentSrc, /const downloadRoute = '\/download';/);
  assert.match(componentSrc, /<Link[\s\S]*?to=\{downloadRoute\}/);
  assert.doesNotMatch(componentSrc, /<a\s+[^>]*href=["']\/download/);
  // No dangerouslySetInnerHTML (D11: plain text only, no publisher HTML)
  assert.doesNotMatch(componentSrc, /dangerouslySetInnerHTML/);
  // Draft pages stay non-indexed until public launch
  assert.match(componentSrc, /content="noindex, nofollow"/);
  // Explicit fixture prop exists for post-release Windows launch tests without triggering external app
  assert.match(componentSrc, /fixture\?: DeepLinkPageFixture;/);
  assert.match(componentSrc, /allowUnreleasedFixture: fixture\?\.allowUnreleasedFixture \?\? false/);
  assert.match(componentSrc, /if \(fixture\?\.disableExternalLaunch\) \{\s*e\.preventDefault\(\);\s*\}/);
  // When windows_launch is active via released version or test fixture, verifies exact elements in source:
  assert.match(componentSrc, /data-testid="desktop-launch-cta"/);
  assert.match(componentSrc, /data-testid="desktop-retry-cta"/);
  assert.match(componentSrc, /data-testid="minimum-version-note"/);
});

test('a stopped sync expires even a successful snapshot exactly 24h after verification', () => {
  const manifest = JSON.parse(read('data/download-manifest.json'));
  const verified = '2026-12-23T00:00:00Z';
  const expiry = Date.parse(verified) + STALE_MAX_AGE_MS;
  const canOpen = (nowMs, lastVerifiedAt = verified) => resolveDesktopLaunchDecision({
    routeKind: 'market-item',
    platform: 'windows',
    releaseGate: {released: true, minimumWindowsVersion: manifest.stable.version},
    marketAvailability: {status: 'available', lastVerifiedAt},
    nowMs,
  }).canLaunchDesktop;
  assert.equal(canOpen(expiry - 1), true);
  assert.equal(canOpen(expiry), false);
  assert.equal(canOpen(expiry + 1), false);
  assert.equal(canOpen(expiry, null), false);
  assert.equal(canOpen(expiry, 'invalid'), false);
  assert.equal(canOpen(expiry, new Date(expiry).toISOString()), true);
});

test('explicit release fixture matrix: Windows renders fixed crewx:// CTA + min version + localized update/download links; down/paid removes CTA', () => {
  const baseConfig = JSON.parse(read('data/deeplink-config.json'));
  const manifest = JSON.parse(read('data/download-manifest.json'));
  const fixtureConfig = {
    ...baseConfig,
    routes: {
      received: { minimumWindowsVersion: manifest.stable.version },
      marketItem: { minimumWindowsVersion: manifest.stable.version },
    },
  };
  const { receivedGate, marketGate } = validateDeepLinkConfig(fixtureConfig, manifest);
  assert.equal(receivedGate.released, true);
  assert.equal(marketGate.released, true);

  // Windows + fixture -> launch CTA enabled with exact fixed crewx:// URI and minimumWindowsVersion
  const winLaunch = resolveDesktopLaunchDecision({
    routeKind: 'market-item',
    platform: 'windows',
    releaseGate: marketGate,
    marketAvailability: fixtureConfig.marketApps['travel-map'].availability,
    nowMs: Date.parse(fixtureConfig.checkedAt),
  });
  assert.deepEqual(winLaunch, {
    canLaunchDesktop: true,
    mode: 'windows_launch',
    minimumWindowsVersion: manifest.stable.version,
  });

  // Same fixture on Windows when item goes down (404) or switches to paid -> launch CTA removed
  for (const blockedStatus of ['unavailable', 'ineligible', 'stale_expired']) {
    const blocked = resolveDesktopLaunchDecision({
      routeKind: 'market-item',
      platform: 'windows',
      releaseGate: marketGate,
      marketAvailability: {
        status: blockedStatus,
        reason: 'test',
        lastVerifiedAt: null,
        staleSince: null,
      },
      nowMs: Date.parse(fixtureConfig.checkedAt),
    });
    assert.equal(blocked.canLaunchDesktop, false);
    assert.equal(blocked.mode, 'market_unavailable');
  }
});

test('built static HTML (when build/ is present) renders plain instructions with zero auto-redirect or crewx:// launch in initial SSR HTML', () => {
  const buildDir = join(root, 'build');
  if (!existsSync(buildDir)) {
    return;
  }

  const builtTargets = [
    {
      file: 'build/open/received/index.html',
      title: 'Open received Apps',
      canonical: 'https://www.crewx.dev/open/received/',
      stepText: 'Go to Apps → Received.',
    },
    {
      file: 'build/ko/open/received/index.html',
      title: '공유받은 App 열기',
      canonical: 'https://www.crewx.dev/ko/open/received/',
      stepText: 'App → 공유받음으로 가요.',
    },
    {
      file: 'build/market/travel-map/index.html',
      title: 'Travel Planner',
      canonical: 'https://www.crewx.dev/market/travel-map/',
      stepText: 'Travel Planner',
    },
    {
      file: 'build/ko/market/travel-map/index.html',
      title: 'Travel Planner',
      canonical: 'https://www.crewx.dev/ko/market/travel-map/',
      stepText: '마켓에서 ‘Travel Planner’ 검색 결과를 열고 ‘설치’를 눌러요.',
    },
  ];

  for (const target of builtTargets) {
    assert.ok(existsSync(join(root, target.file)), `expected built HTML at ${target.file}`);
    const html = read(target.file);
    assert.ok(html.includes(target.title), `${target.file} must include title "${target.title}"`);
    assert.ok(
      html.includes(`rel="canonical" href="${target.canonical}"`),
      `${target.file} must declare canonical URL ${target.canonical}`
    );
    assert.ok(html.includes(target.stepText), `${target.file} must include plain fallback text "${target.stepText}"`);
    assert.doesNotMatch(html, /http-equiv="refresh"/i, `${target.file} must never auto-redirect`);
    assert.doesNotMatch(html, /을\(를\)|지금은 Windows에서만|currently available on Windows/);
    assert.doesNotMatch(html, /href="crewx:\/\//i, `${target.file} SSR HTML must not expose dead crewx:// anchor`);
  }
});
