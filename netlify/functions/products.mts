import {ApiError} from '../lib/api-error.mts';
import {catalogDatabase,publicList,publicDetail,catalogRevision,cartQuote} from '../lib/public-products.mts';
import {object,parseQuoteItems,readJson,str,uuid} from '../lib/request-input.mts';

const headers={'Cache-Control':'no-store','Netlify-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
export default function products(request:Request){return handleProducts(request,process.env);}

export async function handleProducts(request:Request,env:NodeJS.ProcessEnv,local=false) {
  try {
    const url=new URL(request.url);
    const action=url.searchParams.get('action')??'list';
    const image=url.searchParams.get('image');
    if(request.method==='POST'&&action==='quote'&&!image){
      const origin=request.headers.get('origin');
      if(origin!==url.origin||['cross-site','same-site'].includes(request.headers.get('sec-fetch-site')??'')) return json({error:'source'},403);
      const data=object(await readJson(request));
      const items=parseQuoteItems(data.items);
      return json(await cartQuote(catalogDatabase(env,local),items,str(data.coupon,40)));
    }
    if(request.method!=='GET') return json({error:'method'},405);
    const sql=catalogDatabase(env,local);
    if(image){
      if(!uuid(image)) return json({error:'not_found'},404);
      const [file]=await sql<{mime:string;content:Buffer}[]>`select mime,content from whose_bag.published_product_images where id=${image}`;
      return file?new Response(new Uint8Array(file.content),{headers:{...headers,'Content-Type':file.mime}}):json({error:'not_found'},404);
    }
    if(action==='list') return json({products:await publicList(sql)});
    if(action==='revision') return json({revision:await catalogRevision(sql)});
    if(action==='detail'){
      const path=str(url.searchParams.get('slug'));
      const product=await publicDetail(sql,path.split('--')[0]);
      return product?json({product}):json({error:'not_found'},404);
    }
    return json({error:'not_found'},404);
  } catch(error) {
    if(error instanceof ApiError) return json({error:error.code},error.status);
    console.error('Catalog API unavailable', (error as {code?:string})?.code);
    return json({error:'catalog_unavailable'},503);
  }
}
