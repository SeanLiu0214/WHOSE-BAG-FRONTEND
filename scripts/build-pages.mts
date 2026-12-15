import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve, join, dirname} from 'node:path';
import {newsItems} from '../src/data.ts';
import {startPreviewCatalog} from '../preview/catalog.mts';
import {catalogDatabase, publicDetail} from '../netlify/lib/public-products.mts';
import type {ProductDetail} from '../src/products/public-model.ts';

const out = resolve('dist-pages');
const entry = join(out, 'index.html');
const siteUrl = 'https://seanliu0214.github.io/WHOSE-BAG-FRONTEND/';
const measurementId = 'G-RVFEQP1LJJ';
const containerId = 'GTM-WZTB4BZR';
const gtmPreviewOnly = true;
const canonicalRoutes = new Map(['', 'shop', 'faq', 'contact', 'terms', 'privacy'].map(path => [path, path]));
const memberSections = [
  'orders', 'cart', 'purchases', 'membership', 'points', 'coupons', 'credits', 'favorites',
  'history', 'restock-alerts', 'price-alerts', 'profile', 'addresses', 'security', 'settings',
  'events', 'requests',
];
const registration = ['register', 'register/terms', 'register/verify', 'register/complete'];
const routes = [
  'about', 'news', 'shop', 'search', 'faq', 'contact', 'cart', 'checkout', 'checkout/payment',
  'checkout/complete', 'login', 'forgot-password', 'reset-password', 'resend-verification',
  'order-lookup', 'terms', 'privacy', 'auth/callback', 'auth/continue', 'account', 'member',
  ...newsItems.map(({id}) => 'news/' + id),
  ...registration,
  ...registration.map(path => 'member/' + path),
  ...memberSections.flatMap(section => ['account/' + section, 'member/' + section]),
];

// Export only the synthetic local preview's public product view.
const catalog = await startPreviewCatalog();
const sql = catalogDatabase({CATALOG_DATABASE_URL: catalog.url}, true);
try {
  const aliases = await sql<{value:string; slug:string}[]>`select urls.value, products.slug
    from whose_bag.published_product_urls urls join whose_bag.published_products products
      on urls.product_id = products.id order by urls.value`;
  const products: ProductDetail[] = [];
  for (const slug of new Set(aliases.map(item => item.slug))) {
    const product = await publicDetail(sql, slug);
    if (!product) throw new Error('Missing public demo product: ' + slug);
    products.push(product);
  }
  const json = JSON.stringify({products, aliases: Object.fromEntries(aliases.map(({value, slug}) => [value, slug]))},
    (_key, value) => typeof value === 'string' && value.startsWith('/.netlify/functions/products?image=')
      ? '/assets/logo.jpg' : value);
  await writeFile(join(out, 'catalog.json'), json);
  for (const {value} of aliases) {
    if (!/^[a-z0-9-]+$/.test(value)) throw new Error('Invalid demo route: ' + value);
    routes.push('product/' + value, 'products/' + value);
  }
  for (const {value, slug} of aliases) {
    const canonical = 'products/' + slug;
    if (!routes.includes(canonical)) throw new Error('Missing canonical demo route: ' + canonical);
    canonicalRoutes.set('product/' + value, canonical);
    canonicalRoutes.set('products/' + value, canonical);
  }
} finally {
  await sql.end({timeout:5});
  await catalog.close();
}

const template = await readFile(entry, 'utf8');
const pageUrl = (path: string) => new URL(path && path + '/', siteUrl).href;

function tagManager(publishedUrl: string, canonicalUrl: string) {
  return `<script>
    (() => {
      if (location.origin + location.pathname !== ${JSON.stringify(publishedUrl)}) return;

      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({'gtm.start': new Date().getTime(), event: 'gtm.js'});
      const loader = document.createElement('script');
      loader.async = true;
      loader.src = 'https://www.googletagmanager.com/gtm.js?id=${containerId}';
      document.head.append(loader);

      const canonicalUrl = ${JSON.stringify(canonicalUrl)};
      const query = new URLSearchParams(location.search);
      const isPreview = query.has('gtm_debug');
      if (canonicalUrl !== ${JSON.stringify(publishedUrl)} || (query.size > 0 && !isPreview)) return;
      if (${gtmPreviewOnly} && !isPreview) return;

      window.dataLayer.push({
        event: 'wb_analytics_ready',
        wbPageLocation: canonicalUrl,
        wbPageReferrer: document.referrer ? new URL(document.referrer).origin : ''
      });
      window.dataLayer.push({event: 'wb_page_view'});

      function checkScrollDepth() {
        const height = document.documentElement.scrollHeight;
        if (!height || (window.scrollY + window.innerHeight) / height < 0.5) return;
        window.removeEventListener('scroll', checkScrollDepth);
        window.removeEventListener('resize', checkScrollDepth);
        window.dataLayer.push({event: 'wb_scroll_50'});
      }

      window.addEventListener('load', () => {
        window.addEventListener('scroll', checkScrollDepth, {passive: true});
        window.addEventListener('resize', checkScrollDepth);
        checkScrollDepth();
      }, {once: true});
    })();
  </script>`;
}

const tagManagerFallback = '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id='
  + containerId + '" title="Google Tag Manager" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>';

function googleTag(publishedUrl: string, canonicalUrl: string) {
  return `<script>
    (() => {
      if (location.origin + location.pathname !== ${JSON.stringify(publishedUrl)}) return;
      if (new URLSearchParams(location.search).has('gtm_debug')) return;

      const measurementId = ${JSON.stringify(measurementId)};
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', measurementId, {
        page_location: ${JSON.stringify(canonicalUrl)},
        page_referrer: document.referrer ? new URL(document.referrer).origin : ''
      });

      const loader = document.createElement('script');
      loader.async = true;
      loader.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
      document.head.append(loader);
    })();
  </script>`;
}

for (const path of ['', ...routes]) {
  const canonical = canonicalRoutes.get(path);
  const metadata = canonical === undefined
    ? '<meta name="robots" content="noindex">'
    : '<link rel="canonical" href="' + pageUrl(canonical) + '">'
      + (gtmPreviewOnly ? googleTag(pageUrl(path), pageUrl(canonical)) : '');
  const file = join(out, path, 'index.html');
  await mkdir(dirname(file), {recursive:true});
  const html = template.replace('</head>', metadata + '</head>');
  await writeFile(file, canonical === undefined ? html : html
    .replace('<head>', '<head>' + tagManager(pageUrl(path), pageUrl(canonical)))
    .replace('<body>', '<body>' + tagManagerFallback));
}
await writeFile(join(out, '404.html'), template.replace('</head>', '<meta name="robots" content="noindex"></head>'));

const locations = [...canonicalRoutes]
  .filter(([path, canonical]) => path === canonical)
  .map(([path]) => '  <url><loc>' + pageUrl(path).replaceAll('&', '&amp;') + '</loc></url>');
await writeFile(join(out, 'sitemap.xml'), [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...locations,
  '</urlset>',
  '',
].join('\n'));
