#!/usr/bin/env node
/**
 * Checks curated Marketplace Apps in data/deeplink-config.json against
 * GET /api/v1/catalog/:slug and updates their availability state according to
 * DESIGN.md D11:
 *   - 200 + public active free App -> available (resets staleSince, syncs verified public name/author)
 *   - 404 / paid / non-App / inactive -> unavailable or ineligible (button removed immediately)
 *   - timeout / 5xx -> retains usability for up to 24h (stale), then removes button (stale_expired)
 *
 * Also validates data/deeplink-config.json against data/download-manifest.json
 * so an unreleased or malformed minimumWindowsVersion fails loudly.
 *
 * Usage:
 *   node scripts/sync-deeplink-market.mjs            # verify & write data/deeplink-config.json
 *   node scripts/sync-deeplink-market.mjs --dry-run  # print updated JSON without writing
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  checkMarketAppAvailability,
  validateDeepLinkConfig,
} from '../src/lib/deeplink-policy.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CONFIG_PATH = join(root, 'data', 'deeplink-config.json');
const DEFAULT_MANIFEST_PATH = join(root, 'data', 'download-manifest.json');

export function parseArgs(argv) {
  const args = {
    configPath: DEFAULT_CONFIG_PATH,
    manifestPath: DEFAULT_MANIFEST_PATH,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--dry-run') {
      args.dryRun = true;
    } else if (flag === '--config') {
      const val = argv[++i];
      if (!val || val.startsWith('--')) throw new Error('--config needs a path');
      args.configPath = resolve(val);
    } else if (flag === '--manifest') {
      const val = argv[++i];
      if (!val || val.startsWith('--')) throw new Error('--manifest needs a path');
      args.manifestPath = resolve(val);
    } else {
      throw new Error(`Unknown argument: ${flag}`);
    }
  }
  return args;
}

export async function syncCuratedMarketApps({
  config,
  downloadManifest,
  fetchImpl = fetch,
  nowIso = new Date().toISOString(),
}) {
  validateDeepLinkConfig(config, downloadManifest);

  const nextMarketApps = {};
  for (const [slug, entry] of Object.entries(config.marketApps)) {
    const nextAvailability = await checkMarketAppAvailability({
      slug,
      marketplaceUrl: config.marketplaceUrl,
      previousAvailability: entry.availability,
      fetchImpl,
      nowIso,
    });

    const verifiedFacts = nextAvailability.publicFacts;
    const cleanAvailability = {
      status: nextAvailability.status,
      reason: nextAvailability.reason,
      lastVerifiedAt: nextAvailability.lastVerifiedAt,
      staleSince: nextAvailability.staleSince,
    };

    nextMarketApps[slug] = {
      ...entry,
      // Keep verified plain public name & author aligned when verified 200 succeeds; never pull HTML.
      name:
        verifiedFacts?.displayName && !/<[a-z!/]/i.test(verifiedFacts.displayName)
          ? verifiedFacts.displayName
          : entry.name,
      author:
        verifiedFacts?.author !== undefined && (!verifiedFacts.author || !/<[a-z!/]/i.test(verifiedFacts.author))
          ? verifiedFacts.author
          : entry.author,
      availability: cleanAvailability,
    };
  }

  const nextConfig = {
    ...config,
    checkedAt: nowIso,
    marketApps: nextMarketApps,
  };

  validateDeepLinkConfig(nextConfig, downloadManifest);
  return nextConfig;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = JSON.parse(readFileSync(args.configPath, 'utf8'));
  const downloadManifest = JSON.parse(readFileSync(args.manifestPath, 'utf8'));

  const updated = await syncCuratedMarketApps({ config, downloadManifest });
  if (args.dryRun) {
    console.log(JSON.stringify(updated, null, 2));
    return;
  }

  writeFileSync(args.configPath, JSON.stringify(updated, null, 2) + '\n');
  for (const [slug, app] of Object.entries(updated.marketApps)) {
    console.log(
      `[${slug}] status=${app.availability.status} reason=${app.availability.reason} lastVerifiedAt=${app.availability.lastVerifiedAt}`
    );
  }
}

const isEntrypoint =
  process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
