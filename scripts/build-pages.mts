import {copyFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve, join, dirname} from 'node:path';
import {newsItems} from '../src/data.ts';
import {startPreviewCatalog} from '../preview/catalog.mts';
import {catalogDatabase, publicDetail} from '../netlify/lib/public-products.mts';
import type {ProductDetail} from '../src/products/public-model.ts';

const out = resolve('dist-pages');
const entry = join(out, 'index.html');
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
} finally {
  await sql.end({timeout:5});
  await catalog.close();
}

for (const path of routes) {
  const file = join(out, path, 'index.html');
  await mkdir(dirname(file), {recursive:true});
  await copyFile(entry, file);
}
await copyFile(entry, join(out, '404.html'));
