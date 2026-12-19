import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve, join, dirname} from 'node:path';
import {newsItems} from '../src/data.ts';
import {startPreviewCatalog} from '../preview/catalog.mts';
import {catalogDatabase, publicDetail} from '../netlify/lib/public-products.mts';
import type {ProductDetail} from '../src/products/public-model.ts';

const out = resolve('dist-pages');
const entry = join(out, 'index.html');
const siteUrl = 'https://seanliu0214.github.io/WHOSE-BAG-FRONTEND/';
const containerId = 'GTM-WZTB4BZR';
const canonicalRoutes = new Map(['', 'shop', 'faq', 'contact', 'terms', 'privacy'].map(path => [path, path]));
const pageMetadata = new Map<string, {title: string; description: string}>([
  ['', {title:'WHOSE BAG｜日系機能包・後背包・側背包・真皮包', description:'WHOSE BAG 精選日系機能包、後背包、側背包、真皮包與日常實用包款，提供兼具設計與收納機能的日常選擇。'}],
  ['shop', {title:'逛逛商品｜包包・後背包・側背包・皮夾｜WHOSE BAG', description:'探索 WHOSE BAG 精選後背包、側背包、手提包、真皮包與皮夾，兼具日常穿搭與實用收納機能。'}],
  ['faq', {title:'購物須知｜付款・配送・退換貨 FAQ｜WHOSE BAG', description:'WHOSE BAG 購物須知，提供付款方式、運費、配送、訂單修改、出貨時間、超商取貨及退換貨等常見問題說明。'}],
  ['contact', {title:'聯絡我們｜客服與購物諮詢｜WHOSE BAG', description:'了解 WHOSE BAG 客服聯絡方式與服務時間，商品、配送及購物問題可透過客服管道諮詢。'}],
  ['terms', {title:'服務條款｜WHOSE BAG', description:'閱讀 WHOSE BAG 網站服務、會員使用與相關權利義務的服務條款。'}],
  ['privacy', {title:'隱私權政策｜WHOSE BAG', description:'了解 WHOSE BAG 對個人資料的蒐集、使用、保護及相關權利的隱私權政策。'}],
]);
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
    const pageTitle = product.seoTitle || product.name + '｜WHOSE BAG';
    const pageDescription = product.metaDescription || `瀏覽 WHOSE BAG ${product.name}的示範規格、尺寸、顏色與購物車操作。此頁為商品功能展示，商品與庫存為示範資料。`;
    products.push({...product, seoTitle:pageTitle, metaDescription:pageDescription});
    pageMetadata.set('products/' + slug, {title:pageTitle, description:pageDescription});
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
const escapeHtml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function withMetadata(html: string, path: string, canonical: string | undefined) {
  const detail = pageMetadata.get(canonical ?? path);
  if (!detail) return html;
  const title = escapeHtml(detail.title);
  const description = escapeHtml(detail.description);
  html = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${description}$2`);
  if (canonical === undefined || canonical !== path) return html;
  const schema = {
    '@context':'https://schema.org', '@type': path ? 'WebPage' : 'WebSite',
    name:detail.title, description:detail.description, url:pageUrl(path), inLanguage:'zh-Hant',
    ...(path ? {isPartOf:{'@type':'WebSite', name:'WHOSE BAG', url:siteUrl}} : {}),
  };
  return html.replace('</head>', `<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script></head>`);
}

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
      if (canonicalUrl !== ${JSON.stringify(publishedUrl)} || [...query.keys()].some(key => key !== 'gtm_debug')) return;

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

for (const path of ['', ...routes]) {
  const canonical = canonicalRoutes.get(path);
  const metadata = canonical === undefined
    ? '<meta name="robots" content="noindex">'
    : '<link rel="canonical" href="' + pageUrl(canonical) + '">';
  const file = join(out, path, 'index.html');
  await mkdir(dirname(file), {recursive:true});
  const html = withMetadata(template, path, canonical).replace('</head>', metadata + '</head>');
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
