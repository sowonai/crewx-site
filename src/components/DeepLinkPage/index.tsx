import React, {useEffect, useState} from 'react';
import Head from '@docusaurus/Head';
import Link from '@docusaurus/Link';
import downloadManifest from '@site/data/download-manifest.json';
import defaultDeepLinkConfig from '@site/data/deeplink-config.json';
import {TopNav, LandingFooter} from '@site/src/components/Landing/TopNav';
import {
  STALE_MAX_AGE_MS,
  buildCanonicalPageUrl,
  buildFixedDesktopUri,
  detectViewerPlatform,
  resolveDesktopLaunchDecision,
  resolveReleaseGate,
  type CuratedMarketAppEntry,
  type DeepLinkConfig,
  type ViewerPlatform,
} from '@site/src/lib/deeplink-policy.mjs';
import '@site/src/css/landing-v03.css';
import './styles.css';

export type DeepLinkLocale = 'en' | 'ko';

export type DeepLinkPageVariant =
  | {kind: 'received'}
  | {kind: 'market-item'; slug: 'travel-map'};

export interface DeepLinkPageFixture {
  platform?: ViewerPlatform;
  configOverride?: DeepLinkConfig;
  allowUnreleasedFixture?: boolean;
  nowMs?: number;
  disableExternalLaunch?: boolean;
}

export interface DeepLinkPageProps {
  locale: DeepLinkLocale;
  variant: DeepLinkPageVariant;
  /** Optional explicit fixture for unit/SSR tests; unused in production pages. */
  fixture?: DeepLinkPageFixture;
}

type CopyStrings = {
  receivedTitle: string;
  receivedWinLede: string;
  receivedOtherLede: string;
  receivedUnreleasedLede: string;
  receivedPhoneTitle: string;
  receivedOpenCta: string;
  receivedStep1: string;
  receivedStep2: string;
  receivedPhoneIntro: string;
  receivedPhoneHint: string;
  marketBy: (author: string) => string;
  marketOpenCta: string;
  marketOtherLede: string;
  marketUnreleasedLede: string;
  marketStep1: string;
  marketStep2: (appName: string) => string;
  marketPhoneIntro: string;
  marketPhoneHint: string;
  marketUnavailableNote: string;
  afterTitle: string;
  afterBody: string;
  retryCta: string;
  downloadCrewxCta: string;
  getLatestCrewxCta: string;
  noAppYet: string;
  downloadLinkLabel: string;
  minVersionLine: (version: string) => string;
  updateLinkLabel: string;
  copyUrlCta: string;
  copiedMsg: string;
  copyFailedMsg: string;
};

const COPY: Record<DeepLinkLocale, CopyStrings> = {
  en: {
    receivedTitle: 'Open received Apps',
    receivedWinLede: 'Open your received Apps list in CrewX on this Windows PC.',
    receivedOtherLede: 'Follow these steps in CrewX.',
    receivedUnreleasedLede: 'Follow the steps below to open your received Apps in CrewX.',
    receivedPhoneTitle: 'Open this in CrewX on your computer',
    receivedOpenCta: 'Open in CrewX on this PC',
    receivedStep1: 'Open CrewX on your computer.',
    receivedStep2: 'Go to Apps → Received.',
    receivedPhoneIntro: 'Open this address on a Windows PC with CrewX installed.',
    receivedPhoneHint: 'Received Apps open on your computer and do not appear on your phone.',
    marketBy: (author) => `Free · By ${author}`,
    marketOpenCta: 'View in CrewX',
    marketOtherLede: 'Follow these steps in CrewX.',
    marketUnreleasedLede: 'Follow the steps below to view and install this App in CrewX.',
    marketStep1: 'Open CrewX on your computer.',
    marketStep2: (appName) => `In Market, open “${appName}” and press Install.`,
    marketPhoneIntro: 'This App installs in CrewX on your computer. Open this address on your Windows PC.',
    marketPhoneHint: 'It installs on your computer and does not appear on your phone.',
    marketUnavailableNote: 'This App is not currently available to open from this page.',
    afterTitle: 'Did CrewX not open?',
    afterBody: 'If you just installed or updated CrewX, stay on this page and press Open again when setup finishes.',
    retryCta: 'Open again',
    downloadCrewxCta: 'Download CrewX',
    getLatestCrewxCta: 'Get latest CrewX',
    noAppYet: 'Don’t have CrewX yet?',
    downloadLinkLabel: 'Download CrewX',
    minVersionLine: (version) => `Opens in CrewX ${version} or later on Windows.`,
    updateLinkLabel: 'Update CrewX',
    copyUrlCta: 'Copy address',
    copiedMsg: 'Copied ✓',
    copyFailedMsg: 'Could not copy automatically. Long-press the address above to copy it.',
  },
  ko: {
    receivedTitle: '공유받은 App 열기',
    receivedWinLede: '이 컴퓨터의 CrewX에서 공유받은 App 목록을 열어요.',
    receivedOtherLede: 'CrewX에서 직접 여는 방법을 안내할게요.',
    receivedUnreleasedLede: '아래 순서대로 CrewX에서 공유받은 App을 열 수 있어요.',
    receivedPhoneTitle: '컴퓨터의 CrewX에서 열 수 있어요',
    receivedOpenCta: '이 컴퓨터의 CrewX에서 열기',
    receivedStep1: '이 컴퓨터에서 CrewX를 열어요.',
    receivedStep2: 'App → 공유받음으로 가요.',
    receivedPhoneIntro: 'CrewX가 있는 Windows 컴퓨터에서 이 주소를 열어 주세요.',
    receivedPhoneHint: '컴퓨터의 CrewX에서 열리고 폰에는 나타나지 않아요.',
    marketBy: (author) => `무료 · 만든 사람 ${author}`,
    marketOpenCta: 'CrewX에서 보기',
    marketOtherLede: 'CrewX에서 직접 여는 방법을 안내할게요.',
    marketUnreleasedLede: '아래 순서대로 CrewX 마켓에서 이 App을 보고 설치할 수 있어요.',
    marketStep1: '이 컴퓨터에서 CrewX를 열어요.',
    marketStep2: (appName) => `마켓에서 ‘${appName}’ 검색 결과를 열고 ‘설치’를 눌러요.`,
    marketPhoneIntro: '컴퓨터의 CrewX에 설치하는 App이에요. Windows 컴퓨터에서 이 주소를 열어 주세요.',
    marketPhoneHint: '컴퓨터에 설치되고 폰에는 나타나지 않아요.',
    marketUnavailableNote: '지금은 이 페이지에서 바로 열 수 없는 App이에요.',
    afterTitle: '열리지 않나요?',
    afterBody: 'CrewX를 새로 설치하거나 업데이트했다면, 설치가 끝난 뒤 이 페이지에서 ‘다시 열기’를 눌러 주세요.',
    retryCta: '다시 열기',
    downloadCrewxCta: 'CrewX 다운로드',
    getLatestCrewxCta: '최신 CrewX 받기',
    noAppYet: 'CrewX가 아직 없나요?',
    downloadLinkLabel: '다운로드',
    minVersionLine: (version) => `Windows용 CrewX ${version} 이상에서 열려요.`,
    updateLinkLabel: '업데이트 받기',
    copyUrlCta: '주소 복사',
    copiedMsg: '복사했어요',
    copyFailedMsg: '복사하지 못했어요. 위 주소를 길게 눌러 복사해 주세요.',
  },
};

export function resolvePageMeta(
  locale: DeepLinkLocale,
  variant: DeepLinkPageVariant,
  config: DeepLinkConfig = defaultDeepLinkConfig as DeepLinkConfig,
): {title: string; description: string; canonicalUrl: string; appEntry: CuratedMarketAppEntry | null} {
  const c = COPY[locale];
  if (variant.kind === 'received') {
    return {
      title: c.receivedTitle,
      description: c.receivedUnreleasedLede,
      canonicalUrl: buildCanonicalPageUrl({locale, pagePath: 'open/received'}),
      appEntry: null,
    };
  }
  const appEntry = config.marketApps[variant.slug];
  if (!appEntry) {
    throw new Error(`Missing curated market app config for slug "${variant.slug}"`);
  }
  return {
    title: appEntry.name,
    description: appEntry.description[locale],
    canonicalUrl: buildCanonicalPageUrl({locale, pagePath: `market/${appEntry.slug}`}),
    appEntry,
  };
}

export default function DeepLinkPage({locale, variant, fixture}: DeepLinkPageProps): React.ReactElement {
  const copy = COPY[locale];
  const config = (fixture?.configOverride ?? defaultDeepLinkConfig) as DeepLinkConfig;
  const manifestStableVersion =
    (downloadManifest as {stable?: {version?: string} | null})?.stable?.version ?? null;

  const {title, description, canonicalUrl, appEntry} = resolvePageMeta(locale, variant, config);

  const configuredMinVersion =
    variant.kind === 'received'
      ? config.routes.received.minimumWindowsVersion
      : config.routes.marketItem.minimumWindowsVersion;

  const releaseGate = resolveReleaseGate({
    minimumWindowsVersion: configuredMinVersion,
    manifestStableVersion,
    allowUnreleasedFixture: fixture?.allowUnreleasedFixture ?? false,
  });

  // SSR / JS-off initial render always starts as 'other' (plain instructions, no dead launch button),
  // unless an explicit unit-test fixture provides a platform.
  const [platform, setPlatform] = useState<ViewerPlatform>(fixture?.platform ?? 'other');
  const [clickedOnce, setClickedOnce] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (!fixture?.platform && typeof navigator !== 'undefined') {
      setPlatform(detectViewerPlatform(navigator));
    }
    document.body.classList.add('landing-page-active');
    return () => document.body.classList.remove('landing-page-active');
  }, [fixture?.platform]);

  // Hydrate with the same snapshot as SSR, then expire even an already-open tab.
  const [viewTime, setViewTime] = useState(() => Date.parse(config.checkedAt));
  const expiresAt = Date.parse(appEntry?.availability.lastVerifiedAt ?? '') + STALE_MAX_AGE_MS;
  useEffect(() => {
    if (!Number.isFinite(expiresAt) || fixture?.nowMs !== undefined) return;
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      setViewTime(now);
      if (expiresAt > now) timer = window.setTimeout(refresh, Math.min(expiresAt - now, STALE_MAX_AGE_MS));
    };
    refresh();
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [expiresAt, fixture?.nowMs]);

  const decision = resolveDesktopLaunchDecision({
    routeKind: variant.kind,
    platform,
    releaseGate,
    marketAvailability: appEntry?.availability ?? null,
    nowMs: fixture?.nowMs ?? viewTime,
  });

  // Fixed URI built strictly from the static page variant — ignores runtime URL parameters.
  const fixedDesktopUri = buildFixedDesktopUri(
    variant.kind === 'received' ? {kind: 'received'} : {kind: 'market-item', slug: variant.slug},
  );

  // Localized download page path (/download on EN, /ko/download on KO via @docusaurus/Link).
  const downloadRoute = '/download';

  const onExplicitLaunchClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Only triggered on explicit user click; never fired on page load.
    const now = fixture?.nowMs ?? Date.now();
    if (appEntry && now >= expiresAt) {
      e.preventDefault();
      setViewTime(now);
      return;
    }
    setClickedOnce(true);
    if (fixture?.disableExternalLaunch) {
      e.preventDefault();
    }
  };

  const onCopyAddress = async () => {
    let ok = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(canonicalUrl);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = canonicalUrl;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }

    setCopyStatus(ok ? 'copied' : 'failed');
  };

  const isMarket = variant.kind === 'market-item' && appEntry !== null;
  const heading =
    !isMarket && decision.mode === 'phone_copy' ? copy.receivedPhoneTitle : title;

  let subheading: string | null = description;
  if (!isMarket) {
    if (decision.mode === 'windows_launch') {
      subheading = copy.receivedWinLede;
    } else if (decision.mode === 'phone_copy') {
      subheading = null;
    } else if (decision.mode === 'other_desktop_instructions') {
      subheading = copy.receivedOtherLede;
    } else if (decision.mode === 'windows_unreleased_instructions') {
      subheading = copy.receivedUnreleasedLede;
    }
  }

  return (
    <div className={locale === 'ko' ? 'landing-page-wrapper landing-ko' : 'landing-page-wrapper'}>
      <Head>
        <html className="crewx-landing" />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={`${title} — CrewX`} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={canonicalUrl} />
      </Head>

      <TopNav />

      <main className="dlk-main" data-deeplink-mode={decision.mode}>
        <div className="dlk-inner">
          <h1>{heading}</h1>
          {subheading && <p className="dlk-lede">{subheading}</p>}
          {isMarket && appEntry?.author && (
            <p className="dlk-by">{copy.marketBy(appEntry.author)}</p>
          )}

          <div className="dlk-card">
            {decision.mode === 'market_unavailable' && (
              <p className="dlk-note" style={{marginBottom: 0}} role="status">
                {copy.marketUnavailableNote}
              </p>
            )}

            {decision.mode === 'phone_copy' && (
              <>
                <p className="dlk-note">
                  {isMarket ? copy.marketPhoneIntro : copy.receivedPhoneIntro}
                </p>
                <p className="dlk-addr" data-testid="canonical-url">
                  {canonicalUrl}
                </p>
                <button
                  type="button"
                  className="btn primary dlk-cta"
                  onClick={onCopyAddress}
                >
                  {copy.copyUrlCta}
                </button>
                {copyStatus !== 'idle' && (
                  <p className="dlk-quiet" role="status">
                    {copyStatus === 'copied' ? copy.copiedMsg : copy.copyFailedMsg}
                  </p>
                )}
                <p className="dlk-quiet">
                  {isMarket ? copy.marketPhoneHint : copy.receivedPhoneHint}
                </p>
              </>
            )}

            {(decision.mode === 'other_desktop_instructions' ||
              decision.mode === 'windows_unreleased_instructions') && (
              <>
                {isMarket && (
                  <p className="dlk-note">
                    {decision.mode === 'other_desktop_instructions'
                      ? copy.marketOtherLede
                      : copy.marketUnreleasedLede}
                  </p>
                )}
                <ol className="dlk-steps">
                  <li>{isMarket ? copy.marketStep1 : copy.receivedStep1}</li>
                  <li>
                    {isMarket && appEntry
                      ? copy.marketStep2(appEntry.name)
                      : copy.receivedStep2}
                  </li>
                </ol>
                <div className="dlk-card-foot">
                  <p className="dlk-quiet">
                    {copy.noAppYet}{' '}
                    <Link to={downloadRoute} target="_blank" rel="noopener noreferrer">{copy.downloadLinkLabel}</Link>
                  </p>
                </div>
              </>
            )}

            {decision.mode === 'windows_launch' && decision.canLaunchDesktop && (
              <>
                <a
                  className="btn primary dlk-cta"
                  href={fixedDesktopUri}
                  onClick={onExplicitLaunchClick}
                  data-testid="desktop-launch-cta"
                >
                  {isMarket ? copy.marketOpenCta : copy.receivedOpenCta}
                </a>

                {clickedOnce ? (
                  <div className="dlk-after">
                    <h2>{copy.afterTitle}</h2>
                    <p>{copy.afterBody}</p>
                    <div className="dlk-after-actions">
                      <a
                        className="btn"
                        href={fixedDesktopUri}
                        onClick={onExplicitLaunchClick}
                        data-testid="desktop-retry-cta"
                      >
                        {copy.retryCta}
                      </a>
                      <Link
                        className="btn"
                        to={downloadRoute}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {isMarket ? copy.getLatestCrewxCta : copy.downloadCrewxCta}
                      </Link>
                    </div>
                  </div>
                ) : (
                  <p className="dlk-quiet">
                    {copy.noAppYet}{' '}
                    <Link
                      to={downloadRoute}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {copy.downloadLinkLabel}
                    </Link>
                  </p>
                )}

                {decision.minimumWindowsVersion && (
                  <p className="dlk-quiet" data-testid="minimum-version-note">
                    {copy.minVersionLine(decision.minimumWindowsVersion)}{' '}
                    <Link
                      to={downloadRoute}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {copy.updateLinkLabel}
                    </Link>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}
