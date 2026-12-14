import postgres from 'postgres';
import {ApiError} from './api-error.mts';
import {taipei} from './request-input.mts';
import {colors,type ShopVariant} from '../../src/shop/catalog.ts';
import {summarizeQuote,type ProductDetail,type PublicImage,type QuoteLine,type QuotedLine} from '../../src/products/public-model.ts';

let connection:{url:string;sql:ReturnType<typeof postgres>}|undefined;
export function catalogDatabase(env:NodeJS.ProcessEnv,local:boolean) {
  const url=env.CATALOG_DATABASE_URL;
  if(!url) throw new ApiError(503,'catalog_unconfigured');
  const loopback=local&&['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname);
  const ca=env.CATALOG_DATABASE_CA_CERT_BASE64;
  if(connection?.url!==url) connection={url,sql:postgres(url,{max:2,prepare:false,connect_timeout:5,idle_timeout:20,
    ssl:loopback?false:ca?{ca:Buffer.from(ca,'base64'),rejectUnauthorized:true}:'verify-full'})};
  return connection.sql;
}
type Sql=ReturnType<typeof catalogDatabase>;
type PublicVariant={id:string;code:string;stock:number;name:string;color?:string;style?:string;price:number|null;image:PublicImage|null};
type PublishedProductDocument = Omit<ProductDetail,
  'id' | 'code' | 'slug' | 'type' | 'color' | 'image' | 'imageAlt' | 'sales' | 'colors' | 'badge' |
  'addedAt' | 'originalPrice' | 'bestselling' | 'campaignIds'> & {
  primaryCategory: string;
  originalPrice: number | null;
  hasVariants?: boolean;
  bestselling?: boolean;
  campaignIds?: string[];
  promotion: {enabled: boolean; price: number | null; startsAt: string; endsAt: string};
};
type PublicRow={id:string;code:string;slug:string;created_at:Date;published_at:Date|null;document:PublishedProductDocument;variants:PublicVariant[];as_of:Date};

function discountedPrice(base:number,p:PublishedProductDocument,now:number) {
  const promo=p.promotion;
  if(!promo.enabled||promo.price===null) return base;
  const start=taipei(promo.startsAt),end=taipei(promo.endsAt);
  return start&&end&&Date.parse(start)<=now&&now<Date.parse(end)?Math.min(promo.price,base):base;
}
function present(row:PublicRow):ProductDetail {
  const p=row.document, now=+row.as_of;
  const image=p.images?.[0];
  const colorsForProduct:ShopVariant[]=row.variants.map(v=>({id:v.id,name:v.name,code:v.code,stock:v.stock,
    price:discountedPrice(v.price??p.price,p,now),image:v.image?.url,color:v.color,style:v.style,
    hex:colors.find(c=>(v.color||v.name)===c.id||(v.color||v.name).includes(c.name.replace(/色$/, '')))?.hex??'#b9bbaf'}));
  if(!colorsForProduct.length&&p.stock>=0&&!p.hasVariants)
    colorsForProduct.push({id:'default',name:'單一款式',code:row.code,hex:'#b9bbaf',stock:p.stock,price:discountedPrice(p.price,p,now)});
  const selling=colorsForProduct.filter(v=>v.stock>0);
  const options=selling.length?selling:colorsForProduct;
  const price=options.length?Math.min(...options.map(v=>v.price)):discountedPrice(p.price,p,now);
  const originalPrice=Math.max(p.originalPrice??0,discountedPrice(p.price,p,now)<p.price?p.price:0);
  return {id:row.id,code:row.code,slug:row.slug,name:p.name,brand:p.brand,categories:[...new Set([p.primaryCategory,...(p.categories??[])].filter(Boolean))],
    price,originalPrice:originalPrice>price?originalPrice:undefined,image:image?.url||'/assets/product-placeholder.svg',
    imageAlt:image?.alt??p.name,type:p.primaryCategory?.toUpperCase()??'',color:'sand',material:p.material,
    features:p.features??[],tags:p.tags,rank:p.rank,sales:0,stock:p.stock,colors:colorsForProduct,
    badge:p.isNew?'NEW':p.bestselling?'BEST':originalPrice>price?'SALE':'',
    addedAt:(row.published_at??row.created_at).toISOString(),featured:p.featured,isNew:p.isNew,bestselling:p.bestselling??false,campaignIds:p.campaignIds??[],
    description:p.description,shortDescription:p.shortDescription,images:p.images??[],detailImages:p.detailImages,specs:p.specs,
    dimensions:p.dimensions,origin:p.origin,weight:p.weight,variantName:p.variantName,seoTitle:p.seoTitle,metaDescription:p.metaDescription,
    seoKeywords:p.seoKeywords,canonicalUrl:p.canonicalUrl,shareImage:p.shareImage};
}

function selectProducts(sql:Sql, scope:ReturnType<Sql>) {
  return sql<PublicRow[]>`select p.*, statement_timestamp() as as_of,
    coalesce((select jsonb_agg(v.document || jsonb_build_object('id',v.id,'code',v.code,'stock',v.stock) order by v.position,v.id)
             from whose_bag.published_variants v where v.product_id=p.id),'[]'::jsonb) as variants
    from whose_bag.published_products p ${scope} order by (p.document->>'rank')::int, p.id`;
}
export async function publicList(sql:Sql) {
  return (await selectProducts(sql,sql``)).map(row=>{
    const {description,shortDescription,images,detailImages,specs,dimensions,origin,weight,variantName,seoTitle,metaDescription,seoKeywords,canonicalUrl,shareImage,...card}=present(row);
    return card;
  });
}
export async function publicDetail(sql:Sql,path:string) {
  const [row]=await selectProducts(sql,sql`where p.id=(select product_id from whose_bag.published_product_urls where value=${path})`);
  return row?present(row):null;
}
export async function catalogRevision(sql:Sql) {
  const [row]=await sql<{revision:string}[]>`select md5(coalesce(string_agg(
    id::text||':'||version||':'||
    coalesce(((document#>>'{promotion,enabled}')::boolean and statement_timestamp() >=
      nullif(document#>>'{promotion,startsAt}','')::timestamp at time zone 'Asia/Taipei' and statement_timestamp() <
      nullif(document#>>'{promotion,endsAt}','')::timestamp at time zone 'Asia/Taipei')::text,'false'),
    ',' order by id),'')) as revision from whose_bag.published_products`;
  return row.revision;
}
export async function cartQuote(sql:Sql,lines:QuoteLine[],coupon:string) {
  const lookups=lines.map(line=>line.id.split('--')[0]);
  const rows=lookups.length?await selectProducts(sql,sql`where p.id in
    (select product_id from whose_bag.published_product_urls where value=any(${lookups}::text[]))`):[];
  const products=new Map(rows.map(row=>[row.id,present(row)]));
  const aliases=lookups.length?await sql<{value:string;product_id:string}[]>`select value,product_id from whose_bag.published_product_urls where value=any(${lookups}::text[])`:[];
  const ids=new Map(aliases.map(a=>[a.value,a.product_id]));
  const seen=new Map<string,number>();
  const activeProductPromotion=rows.some(row=>discountedPrice(Number.MAX_SAFE_INTEGER,row.document,+row.as_of)!==Number.MAX_SAFE_INTEGER);
  const result=lines.map((line,index):QuotedLine=>{
    const p=products.get(ids.get(lookups[index])??'');
    const variantId=line.id.split('--')[1]??'default';
    const v=p?.colors.find(v=>v.id===variantId);
    if(v&&p) {
      const key=p.id+'/'+v.id;
      seen.set(key,(seen.get(key)??0)+line.quantity);
    }
    const price=v?.price??0;
    return {id:line.id,variant:line.variant,quantity:line.quantity,price,subtotal:Math.round(price*100)*line.quantity/100,
      name:p?.name??'商品目前已下架',code:p?.code,image:v?.image??p?.image??'/assets/product-placeholder.svg',color:p?.color??'sand',
      colorName:v?.name??'',size:null,stock:v?.stock??0,slug:p?.slug??'',type:p?.type??'',originalPrice:v&&p&&p.originalPrice&&p.originalPrice>price?p.originalPrice:undefined,
      unavailable:!p?'product':!v?'variant':undefined,priceChanged:!!v&&line.seenPrice!==undefined&&line.seenPrice!==price};
  });
  const promotionConflict=activeProductPromotion&&coupon==='WELCOME100';
  const quote=summarizeQuote(result,promotionConflict?'':coupon);
  if(promotionConflict)quote.promotionConflict=true;
  quote.canCheckout=quote.canCheckout&&!promotionConflict&&result.every((line,index)=>{
    const id=ids.get(lookups[index]);
    return (seen.get(id+'/'+(line.id.split('--')[1]??'default'))??0)<=line.stock;
  });
  return quote;
}
