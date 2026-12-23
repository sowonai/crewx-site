# CrewX Documentation Site

This is the official documentation and blog site for [CrewX](https://github.com/sowonlabs/crewx), built with [Docusaurus](https://docusaurus.io/).

## 🚀 Quick Start

### Prerequisites

- Node.js version 20.0 or above
- npm 8.0 or above

### Installation

```bash
npm install
```

### Local Development

```bash
npm start
```

This command starts a local development server and opens up a browser window. Most changes are reflected live without having to restart the server.

### Build

```bash
npm run build
```

This command generates static content into the `build` directory and can be served using any static contents hosting service.

### Serve

```bash
npm run serve
```

This command serves the built website locally.

## 📁 Project Structure

```
crewx-site/
├── blog/                   # Blog posts
│   ├── authors.yml        # Blog authors configuration
│   └── tags.yml          # Blog tags configuration
├── docs/                  # Documentation files
│   ├── intro.md          # Getting started guide
│   ├── tutorial-basics/  # Basic tutorials
│   └── tutorial-extras/  # Advanced tutorials
├── src/
│   ├── components/       # React components
│   ├── css/             # Custom CSS
│   └── pages/           # Custom pages
├── static/
│   └── img/             # Static images (logos, etc.)
├── docusaurus.config.ts  # Docusaurus configuration
├── sidebars.ts          # Documentation sidebar
└── package.json
```

## 🎨 Customization

### Updating the Logo

Replace the logo files in `static/img/`:
- `crewx_logo_128x128.png` - Navbar logo
- `crewx_logo_512x512.png` - Social card image
- `favicon.ico` - Browser favicon

### Modifying the Homepage

Edit `src/pages/index.tsx` and `src/components/HomepageFeatures/index.tsx` to customize the landing page.

### Adding Documentation

1. Create a new `.md` file in the `docs/` directory
2. Add frontmatter with `sidebar_position`
3. Update `sidebars.ts` if needed

### Writing Blog Posts

1. Create a new `.md` file in the `blog/` directory
2. Use the naming format: `YYYY-MM-DD-post-title.md`
3. Add frontmatter with title, authors, and tags

## 🚢 Deployment

This site is configured to deploy to GitHub Pages automatically via GitHub Actions.

### Setup GitHub Pages

1. Create a repository named `crewx-site` under the `sowonlabs` organization
2. Push this code to the `main` branch
3. Go to repository Settings → Pages
4. Set Source to "GitHub Actions"
5. The site will be available at `https://sowonlabs.github.io/crewx-site/`

### Manual Deployment

```bash
npm run deploy
```

This command builds the website and pushes to the `gh-pages` branch.

## 📝 Configuration

Key configuration files:

- **docusaurus.config.ts**: Main Docusaurus configuration
  - Site metadata (title, tagline, url)
  - Theme configuration
  - Plugin settings
  - Navbar and footer links

- **sidebars.ts**: Documentation sidebar structure

- **package.json**: Dependencies and scripts

## 🔧 Available Scripts

- `npm start` - Start development server
- `npm run build` - Build production site
- `npm run serve` - Serve built site locally
- `npm run deploy` - Deploy to GitHub Pages
- `npm run clear` - Clear Docusaurus cache
- `npm run typecheck` - Run TypeScript type checking

## 📚 Documentation

For more information about Docusaurus, check out:

- [Docusaurus Documentation](https://docusaurus.io/)
- [Docusaurus GitHub](https://github.com/facebook/docusaurus)

## 📄 License

MIT License - see [CrewX repository](https://github.com/sowonlabs/crewx) for details.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📧 Contact

For questions or support, please visit the [CrewX repository](https://github.com/sowonlabs/crewx) or open an issue.

### Desktop links release checklist

- Keep both `minimumWindowsVersion` values in `data/deeplink-config.json` null until the corresponding Windows installer ships and passes a real-device check. Enable received Apps first, then Market after confirming Marketplace M1–M3 in production. Set each route to its first verified supporting stable version, no higher than `data/download-manifest.json` stable. A preview fixture never establishes support.
- Before publishing Market, schedule `node scripts/sync-deeplink-market.mjs` hourly. Rebuild and publish the refreshed snapshot **even when status stays available**. Monitor the deployed `lastVerifiedAt` and alert on missed hourly updates. Publish removals immediately (within two hours of delisting). Only a successful eligible check renews the timestamp. Timeouts and 5xx never renew it. After 24 hours without verification the browser hides Market launch and retry using the device clock. Reload after a fresh deployment.
- Run `npm run typecheck`, `npm run build` and `node --test scripts/verify-deeplink-pages.mjs`. Check EN and KO on Windows (fixed link, minimum, download in a new tab, explicit retry), phone (canonical copy), and Mac (manual instructions). Revert the affected minimum to null and rebuild to disable launch.
