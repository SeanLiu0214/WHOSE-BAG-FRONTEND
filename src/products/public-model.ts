import type {ShopProduct} from '../shop/catalog';

export type ProductDetail = ShopProduct & {
  description: string;
  shortDescription: string;
  images: PublicImage[];
  detailImages?: PublicImage[];
  specs?: string;
  dimensions: {width: number | null; height: number | null; depth: number | null; custom: string};
  origin: string;
  weight: number | null;
  seoTitle: string;
  metaDescription: string;
  seoKeywords?: string;
  canonicalUrl?: string;
  shareImage?: PublicImage | null;
  variantName: string;
};
export type QuoteLine={id:string;variant:string;quantity:number;seenPrice?:number};
export type CartProduct={id:string; variant:string; name:string; code?:string; image:string; color:string; colorName:string; size:null;
  stock:number; price:number; originalPrice?:number; slug:string; type:string; unavailable?:'product'|'variant'};
export type QuotedLine=CartProduct & {quantity:number;subtotal:number;priceChanged?:boolean};
export type CartQuote={lines:QuotedLine[];count:number;subtotal:number;promotions:{label:string;amount:number}[];
  couponDiscount:number;promotionConflict?:boolean;total:number;freeShipping:boolean;shippingRemaining:number;canCheckout:boolean};
export type PublicImage={id: string; name: string; url: string; alt?: string};
export const commerceConfig={freeShippingThreshold:1500,coupons:{WELCOME100:100} as Record<string,number>,
  promotions:[] as {label:string; minimum:number; discount:number}[]};
export function summarizeQuote(lines:QuotedLine[],coupon:string):CartQuote {
  const subtotalCents=lines.reduce((n,line)=>n+Math.round(line.subtotal*100),0);
  let remaining=subtotalCents;
  const promotions=commerceConfig.promotions.filter(p=>subtotalCents>=p.minimum*100).map(p=>{
    const cents=Math.min(remaining,Math.max(0,Math.round(p.discount*100)));remaining-=cents;return {label:p.label,amount:cents/100};
  });
  const discount=Math.min(remaining,Object.hasOwn(commerceConfig.coupons,coupon)?Math.round(commerceConfig.coupons[coupon]*100):0);
  const total=(remaining-discount)/100;
  return {lines,count:lines.reduce((n,p)=>n+p.quantity,0),subtotal:subtotalCents/100,promotions,
    couponDiscount:discount/100,total,freeShipping:total>=commerceConfig.freeShippingThreshold,
    shippingRemaining:Math.max(0,commerceConfig.freeShippingThreshold-total),
    canCheckout:lines.length>0&&lines.every(p=>!p.unavailable&&p.quantity<=p.stock)};
}
