/**
 * Structural checks for the /download page wiring: nav/footer entries,
 * i18n strings, and that both locale page files render the same shared
 * component (so EN/KO can't drift independently).
 *
 * Run with: node --test scripts/verify-download-page.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('navbar has a Download item pointing at /download', () => {
  const config = read('docusaurus.config.ts');
  assert.match(config, /\{to: '\/download', label: 'Download'/);
});

test('footer has a Download link pointing at /download', () => {
  const config = read('docusaurus.config.ts');
  const moreSection = config.slice(config.indexOf("title: 'More'"));
  assert.match(moreSection, /label: 'Download'/);
  assert.match(moreSection, /to: '\/download'/);
});

test('Korean navbar/footer translate the Download label', () => {
  const navbar = JSON.parse(read('i18n/ko/docusaurus-theme-classic/navbar.json'));
  const footer = JSON.parse(read('i18n/ko/docusaurus-theme-classic/footer.json'));
  assert.equal(navbar['item.label.Download']?.message, '다운로드');
  assert.equal(footer['link.item.label.Download']?.message, '다운로드');
});

test('all landing primary CTAs route to the locale-aware /download page', () => {
  const nav = read('src/components/Landing/TopNav.tsx');
  const home = read('src/pages/index.tsx');
  const finalCta = read('src/components/Landing/FinalCta.tsx');
  const pricing = read('src/components/Landing/PricingSection.tsx');

  // A raw <a href="/download"> resolves to the English page even on /ko.
  // @docusaurus/Link resolves per current locale.
  assert.match(nav, /<Link className="btn primary" to="\/download">/);
  const hero = home.slice(home.indexOf('<div className="ctas">'), home.indexOf('<div className="fine">'));
  assert.match(hero, /<Link className="btn primary btn-lg" to="\/download">/);
  assert.match(finalCta, /<Link className="btn primary btn-lg" to="\/download">/);
  assert.match(pricing, /<Link className="btn" to="\/download">/);
  for (const src of [nav, home, finalCta, pricing]) {
    assert.doesNotMatch(src, /<a\s+[^>]*href="\/download"/);
    assert.doesNotMatch(src, /href="#get"/);
  }
});

// Attributes of the stable block's "What's new" anchor (t.changelogLink). This anchor used to be
// the GitHub release link. The not-ready note is a separate branch and is not checked here.
function stableWhatsNewAnchor(component) {
  const start = component.indexOf('{primary ? (');
  const end = component.indexOf(') : (', start);
  assert.ok(start >= 0 && end > start, 'the stable block must be the `primary ? (...) : (...)` branch');
  const anchor = /<(Link|a)\b([^>]*)>\s*\{t\.changelogLink\}/.exec(component.slice(start, end));
  assert.ok(anchor, 'the stable block must render the {t.changelogLink} anchor');
  return { tag: anchor[1], attributes: anchor[2] };
}

// Source of a module-level helper, up to its closing brace at column 0.
function helperSource(component, name) {
  const start = component.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name}() must exist in DownloadPage`);
  return component.slice(start, component.indexOf('\n}\n', start));
}

test('the stable changelog link opens the site release note in the same tab, never GitHub', () => {
  const component = read('src/components/DownloadPage/index.tsx');
  const { tag, attributes } = stableWhatsNewAnchor(component);
  assert.equal(tag, 'Link', 'use the Docusaurus Link so the click stays in the same tab');
  assert.match(attributes, /^\s*to=\{whatsNewPath\(noteSlugs, primary\.version\)\}\s*$/);
  assert.doesNotMatch(attributes, /\bhref\b|\btarget\b|htmlUrl|changelogHref|RELEASES_URL|github\.com/);
});

test('the release note route is /releases/crewx-<stable version>-release, with no locale prefix of its own', () => {
  const component = read('src/components/DownloadPage/index.tsx');
  const helper = helperSource(component, 'whatsNewPath');
  assert.match(helper, /const slug = `crewx-\$\{version\}-release`;/);
  assert.match(helper, /noteSlugs\.includes\(slug\) \? `\/releases\/\$\{slug\}` : '\/releases';/);
  // Link adds the /ko prefix from the build's baseUrl. A prefix here would render /ko/ko/... on Korean.
  assert.doesNotMatch(helper, /\/ko\b|\$\{locale\}|prefix/);
});

test('the changelog link falls back to the release notes list when the build has no note, never GitHub', () => {
  const component = read('src/components/DownloadPage/index.tsx');
  const helper = helperSource(component, 'whatsNewPath');
  assert.match(helper, /\? `\/releases\/\$\{slug\}` : '\/releases';/);
  assert.doesNotMatch(helper, /htmlUrl|RELEASES_URL|github\.com/);
  // The note list is the build config's list for the page's own locale, not a build-time file scan.
  assert.doesNotMatch(component, /require\.context/);
  assert.match(component, /const \{i18n, siteConfig\} = useDocusaurusContext\(\);/);
  assert.match(component, /const noteSlugs = releaseNoteSlugsFor\(siteConfig\.customFields, i18n\.currentLocale\);/);
  // A missing list for the locale fails the build instead of linking every version to the list.
  assert.match(helperSource(component, 'releaseNoteSlugsFor'), /throw new Error\(/);
});

test('every release note slug is crewx-<version>-release and equals its file name slug', () => {
  for (const dir of ['releases', 'i18n/ko/docusaurus-plugin-content-blog-releases']) {
    const notes = readdirSync(join(root, dir)).filter((name) => /\.mdx?$/.test(name));
    assert.ok(notes.length > 0, `${dir} has no release notes`);
    for (const file of notes) {
      const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(read(join(dir, file)))?.[1] ?? '';
      const slug = /^slug:\s*(.+?)\s*$/m.exec(frontMatter)?.[1]?.replace(/^["']|["']$/g, '');
      const fileSlug = file.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.mdx?$/, '');
      assert.match(slug ?? '', /^crewx-\d+\.\d+\.\d+-release$/, `${dir}/${file}: slug must be crewx-<version>-release`);
      assert.equal(slug, fileSlug, `${dir}/${file}: slug must equal its file name slug`);
    }
  }
});

test('docusaurus.config.ts gives the download page each locale release note slugs from its releases folder', () => {
  const config = read('docusaurus.config.ts');
  assert.match(config, /const KO_RELEASES_DIR = path\.join\(__dirname, 'i18n', 'ko', 'docusaurus-plugin-content-blog-releases'\);/);
  assert.match(config, /customFields: \{\s*releaseNoteSlugs: \{\s*en: releaseNoteSlugsIn\(RELEASES_DIR\),\s*ko: releaseNoteSlugsIn\(KO_RELEASES_DIR\),\s*\},\s*\},/);
});

test('the download page shows the stable release only and never the preview (RC)', () => {
  const component = read('src/components/DownloadPage/index.tsx');
  assert.match(component, /const primary = m\.stable;/);
  assert.doesNotMatch(
    component,
    /\bm\.preview\b|manifest\.preview|showSeparatePreviewLink|alsoPreviewNote|alsoPreviewCta|previewCta|previewTag/,
  );
});

test('the first-run copy does not use the "local server" implementation term', () => {
  const component = read('src/components/DownloadPage/index.tsx');
  assert.doesNotMatch(component, /local server/i);
  assert.doesNotMatch(component, /로컬\s*서버/);
});

test('both locale page files render the shared DownloadPage component', () => {
  const en = read('src/pages/download.tsx');
  const ko = read('i18n/ko/docusaurus-plugin-content-pages/download.tsx');
  assert.match(en, /<DownloadPage locale="en" \/>/);
  assert.match(ko, /<DownloadPage locale="ko" \/>/);
});

test('the manifest file exists and only names the approved repo', () => {
  const manifestPath = join(root, 'data', 'download-manifest.json');
  assert.ok(existsSync(manifestPath), 'data/download-manifest.json is missing — run scripts/generate-release-manifest.mjs');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.repo, 'sowonlabs/crewx');
  assert.ok('stable' in manifest && 'preview' in manifest);
});

test('DownloadPage never falls back to a hardcoded download URL outside the manifest', () => {
  const component = read('src/components/DownloadPage/index.tsx');
  // The only "href" driven by release data must come from primary.windows.url;
  // there must be no second, hardcoded asset URL a broken manifest could fall through to.
  const hardcodedAssetUrl = /href=\{?["'`]https:\/\/github\.com\/sowonlabs\/crewx\/releases\/download/;
  assert.doesNotMatch(component, hardcodedAssetUrl);
});
