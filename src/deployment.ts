export const isPages = import.meta.env?.MODE === 'github-pages';

export function pageHref(href: string) {
  if (!isPages || !href.startsWith('/') || href.startsWith('//')) return href;
  const end = href.search(/[?#]/);
  const path = end === -1 ? href : href.slice(0, end);
  return import.meta.env.BASE_URL + path.slice(1) + (path.endsWith('/') ? '' : '/') +
    (end === -1 ? '' : href.slice(end));
}

export function assetHref(href: string) {
  return isPages && href.startsWith('/assets/') ? import.meta.env.BASE_URL + href.slice(1) : href;
}

export function storefrontPath() {
  const path = location.pathname;
  const base = import.meta.env.BASE_URL;
  const local = isPages && (path === base.slice(0, -1) || path.startsWith(base))
    ? '/' + path.slice(base.length) : path;
  return local.replace(/\/+$/, '') || '/';
}
