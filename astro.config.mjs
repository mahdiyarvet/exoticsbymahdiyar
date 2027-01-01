import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Sitemap needs a real lastmod per URL (not one build-time stamp) so Google can tell which
// pages actually changed. Content collections aren't queryable from plain Node here, so we
// read pubDate/updatedDate straight out of each markdown file's frontmatter.
const lastmodBySlug = new Map();
const contentDir = fileURLToPath(new URL('./src/content/', import.meta.url));
for (const [folder, urlPrefix] of [['articles', '/articles/'], ['news', '/news/']]) {
  for (const file of readdirSync(contentDir + folder)) {
    if (!file.endsWith('.md')) continue;
    const raw = readFileSync(contentDir + folder + '/' + file, 'utf8');
    const updated = raw.match(/^updatedDate:\s*(\S+)/m)?.[1];
    const published = raw.match(/^pubDate:\s*(\S+)/m)?.[1];
    const date = updated ?? published;
    if (date) lastmodBySlug.set(urlPrefix + file.replace(/\.md$/, ''), new Date(date));
  }
}

// Landing pages have no frontmatter date; bump this when their text really changes.
const LANDING_UPDATED = new Date('2027-01-01');
const LANDING_PAGE = /^\/((exotic|reptile|bird|snake|turtle|bearded-dragon|parrot|budgerigar|rabbit)-vet|exotic-vet-[a-z]+|about)$/;

// GitHub Pages answers /page with a 301 to /page/. Point every internal link (and JSON-LD url)
// straight at the final address, so visitors and Google never go through that redirect.
const trailingSlashLinks = {
  name: 'trailing-slash-links',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const dist = fileURLToPath(dir);
      const isPage = new Map();
      const check = (path) => {
        if (!isPage.has(path)) isPage.set(path, existsSync(`${dist}${decodeURI(path).slice(1)}/index.html`));
        return isPage.get(path);
      };
      for (const file of readdirSync(dist, { recursive: true })) {
        if (!file.endsWith('.html')) continue;
        const html = readFileSync(dist + file, 'utf8');
        const out = html.replace(/(href="|"https:\/\/exoticsbymahdiyar\.ir)(\/[^"#?.\s]*[^"#?.\s/])(?=["#?])/g,
          (all, start, path) => (check(path) ? `${start}${path}/` : all));
        if (out !== html) writeFileSync(dist + file, out);
      }
    },
  },
};

// pages marked noindex must not be offered to Google in the sitemap
const PRIVATE_PAGES = /\/(appointments-admin|client-admin|client-manage|login|portal|photo-credits)\/$/;

export default defineConfig({
  // online visits were discontinued; old links and search results land on in-person booking
  redirects: { '/visit': '/book/' },
  site: 'https://exoticsbymahdiyar.ir',
  integrations: [
    sitemap({
      // auto-translated news items are noindexed (thin content) -> keep them out of the sitemap too
      filter: (page) => !/\/news\/auto-/.test(page) && !PRIVATE_PAGES.test(page),
      serialize: (item) => {
        const path = new URL(item.url).pathname.replace(/\/$/, '');
        const lastmod = lastmodBySlug.get(path) ?? (LANDING_PAGE.test(path) ? LANDING_UPDATED : undefined);
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
    trailingSlashLinks,
  ],
  markdown: { shikiConfig: { theme: 'github-light' } },
});
