import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {PGLiteSocketServer} from '@electric-sql/pglite-socket';

const imageId = '00000000-0000-4000-8000-000000000001';
const image = {
  id: imageId,
  name: 'WHOSE BAG 本機示範圖片',
  alt: 'WHOSE BAG 本機示範圖片',
  url: '/.netlify/functions/products?image=' + imageId,
};

const products = [
  ['010', 'demo-tote', '示範托特包', 'tote', 790, 5, true, 'published'],
  ['020', 'demo-backpack', '示範日常後背包', 'backpack', 1280, 3, true, 'published'],
  ['030', 'demo-crossbody', '示範真皮斜背包', 'leather', 1480, 0, true, 'published'],
  ['040', 'demo-unpublished', '示範未上架商品', 'tote', 500, 9, false, 'draft'],
] as const;

export async function startPreviewCatalog() {
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({db, host: '127.0.0.1', port: 0, maxConnections: 4});

  try {
    await db.exec('set client_min_messages = warning');
    await db.exec(await readFile(new URL('./catalog.sql', import.meta.url), 'utf8'));
    const logo = await readFile(new URL('../public/assets/logo.jpg', import.meta.url));
    await db.query('insert into whose_bag.product_images values ($1, $2, $3)', [imageId, 'image/jpeg', logo]);

    for (const [rank, slug, name, category, price, stock, visible, status] of products) {
      const id = '00000000-0000-4000-8000-000000000' + rank;
      const hasVariants = category === 'tote' && visible;
      const doc = {
        name, brand: 'WHOSE BAG', primaryCategory: category, categories: [category],
        price, originalPrice: null, stock, rank: Number(rank), cost: 123,
        material: '示範材質', features: ['展示分類、規格、庫存與購物車'], tags: [],
        dimensions: {width: 30, height: 24, depth: 10, custom: ''}, weight: 300,
        description: '本機操作用的示範商品資料。', shortDescription: '本機預覽',
        images: hasVariants ? [image] : [], detailImages: [], hasVariants,
        variantName: '顏色', featured: true, isNew: true, bestselling: true,
        campaignIds: ['five-for-999', 'double-bag', 'leather'], promotion: {enabled: false, price: null},
      };
      await db.query(
        'insert into whose_bag.products (id,code,slug,document,visible,status) values ($1,$2,$3,$4,$5,$6)',
        [id, 'DEMO-' + rank, slug, JSON.stringify(doc), visible, status],
      );
      await db.query('insert into whose_bag.product_identifiers values ($1,$2,$3),($4,$2,$3),($5,$2,$3)',
        [slug, id, 'url', slug + '-old', id]);
      if (hasVariants) {
        await db.query(
          'insert into whose_bag.product_image_links values ($1,$2,true)', [id, imageId]);
        for (const [i, name, color, count, variantPrice] of [[1,'黑色','black',5,null],[2,'米色','beige',0,890]] as const) {
          await db.query('insert into whose_bag.product_variants values ($1,$2,$3,$4,$5,$6,true,null)',
            ['00000000-0000-4000-8000-00000000010' + i, id, 'DEMO-010-' + i, count, i,
              JSON.stringify({name, color, price: variantPrice, image})]);
        }
      }
    }

    await socket.start();
    return {
      db,
      url: 'postgres://demo@' + socket.getServerConn() + '/demo',
      async close() {
        try {
          await socket.stop();
        } finally {
          await db.close();
        }
      },
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}
