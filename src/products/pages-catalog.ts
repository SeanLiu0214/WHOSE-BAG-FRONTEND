import {assetHref} from '../deployment';
import {summarizeQuote,type ProductDetail,type PublicImage,type QuoteLine,type QuotedLine} from './public-model';

type Catalog = {products: ProductDetail[]; aliases: Record<string,string>};

let pending: Promise<Catalog> | undefined;
export function loadPagesCatalog() {
  pending ??= fetch(import.meta.env.BASE_URL + 'catalog.json', {signal:AbortSignal.timeout(10000)})
    .then(async response => {
      if (!response.ok) throw new Error('catalog_unavailable');
      const {products, aliases} = await response.json() as Catalog;
      const image = (item:PublicImage) => ({...item, url:assetHref(item.url)});
      return {aliases, products:products.map(product => ({
        ...product,
        image:assetHref(product.image),
        colors:product.colors.map(color => ({...color, image:color.image && assetHref(color.image)})),
        images:product.images.map(image),
        detailImages:product.detailImages?.map(image),
        shareImage:product.shareImage && image(product.shareImage),
      }))};
    }).catch(error => {
      pending = undefined;
      throw error;
    });
  return pending;
}

export async function quotePagesCart(items: QuoteLine[], coupon: string) {
  const {products} = await loadPagesCatalog();
  const lines = items.map((line): QuotedLine => {
    const [id, option = 'default'] = line.id.split('--');
    const product = products.find(candidate => candidate.id === id);
    const variant = product?.colors.find(candidate => candidate.id === option);
    const price = variant?.price ?? 0;
    return {
      ...line, price, subtotal:Math.round(price * 100) * line.quantity / 100,
      stock:variant?.stock ?? 0, color:product?.color ?? 'sand', colorName:variant?.name ?? '',
      size:null, slug:product?.slug ?? '', name:product?.name ?? '商品目前已下架',
      code:product?.code, image:variant?.image ?? product?.image ?? assetHref('/assets/product-placeholder.svg'),
      type:product?.type ?? '', originalPrice:variant && product?.originalPrice,
      unavailable:!product ? 'product' : !variant ? 'variant' : undefined,
      priceChanged:!!variant && line.seenPrice !== undefined && price !== line.seenPrice,
    };
  });
  return summarizeQuote(lines, coupon);
}
