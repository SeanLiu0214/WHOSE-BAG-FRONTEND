import {Readable} from 'node:stream';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer} from 'vite';
import {handleMember} from './netlify/functions/member.mts';
import {handleProducts} from './netlify/functions/products.mts';
import {startPreviewCatalog} from './preview/catalog.mts';

const port = 4179;
const prefix = '/.netlify/functions/';

function storefrontApi(mode: string): Plugin {
  function configure(server: ViteDevServer | PreviewServer) {
    const demo = mode === 'storefront-demo';
    const settings = demo
      ? startPreviewCatalog().then(catalog => {
          server.httpServer?.once('close', () => void catalog.close().catch(() => {
            server.config.logger.error('Could not close the local catalog.');
          }));
          return {CATALOG_DATABASE_URL: catalog.url};
        }).catch((error: unknown) => {
          server.config.logger.error('Could not start the local catalog: ' + (error instanceof Error ? error.message : 'unknown error'));
          return {};
        })
      : Promise.resolve(loadEnv(mode, server.config.envDir,
          ['VITE_CLERK_PUBLISHABLE_KEY', 'CLERK_SECRET_KEY', 'MEMBER_', 'DATABASE_', 'CATALOG_', 'CHECKOUT_']));

    server.middlewares.use(async (incoming: IncomingMessage, outgoing: ServerResponse, next: () => void) => {
      if (!incoming.url?.startsWith(prefix)) return next();

      try {
        const host = incoming.headers.host ?? '';
        if (!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(host)) {
          outgoing.writeHead(403).end();
          return;
        }
        const url = new URL(incoming.url, 'http://' + host);
        const handler = url.pathname === prefix + 'products' ? handleProducts
          : url.pathname === prefix + 'member' ? handleMember : undefined;
        const method = incoming.method ?? 'GET';
        const headers = new Headers();
        for (const [name, value] of Object.entries(incoming.headers)) {
          for (const item of typeof value === 'string' ? [value] : value ?? []) headers.append(name, item);
        }
        const hasBody = method !== 'GET' && method !== 'HEAD';
        const request = new Request(url, {
          method,
          headers,
          ...(hasBody && {body: Readable.toWeb(incoming) as ReadableStream<Uint8Array>, duplex: 'half'}),
        });
        const reply = handler ? await handler(request, await settings, true)
          : Response.json({error: 'not_found'}, {status: 404});
        outgoing.writeHead(reply.status, Object.fromEntries(reply.headers));
        outgoing.end(Buffer.from(await reply.arrayBuffer()));
      } catch {
        outgoing.writeHead(500, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
        outgoing.end(JSON.stringify({error: 'local_api_error'}));
      }
    });
  }

  return {name: 'whose-bag-storefront-api', configureServer: configure, configurePreviewServer: configure};
}

export default defineConfig(({command, mode}) => ({
  base: mode === 'github-pages' ? '/WHOSE-BAG-FRONTEND/' : '/',
  envDir: mode === 'github-pages' ? false : undefined,
  build: {outDir: mode === 'github-pages' ? 'dist-pages' : 'dist'},
  plugins: command === 'serve' && mode !== 'github-pages' ? [storefrontApi(mode)] : [],
  resolve: {dedupe: ['react', 'react-dom']},
  server: {host: '127.0.0.1', port, strictPort: true, fs: {deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**', '**/.local/**', '**/docs/local/**', '**/database/**']}},
  preview: {host: '127.0.0.1', port, strictPort: true},
}));
