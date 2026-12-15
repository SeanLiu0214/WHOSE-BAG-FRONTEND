import {useEffect,useState,useSyncExternalStore} from 'react';
import type {ShopProduct} from '../shop/catalog';
import type {CartQuote,ProductDetail,QuoteLine} from './public-model';
import {isPages} from '../deployment';
import {loadPagesCatalog,quotePagesCart} from './pages-catalog';

async function request<T>(action:string,params?:URLSearchParams,body?:object):Promise<T|null>{
  const response=await fetch('/.netlify/functions/products?action='+action+(params?'&'+params:''),{
    cache:'no-store',signal:AbortSignal.timeout(10000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  });
  if(response.status===404&&action==='detail') return null;
  if(!response.ok) throw new Error('catalog_unavailable');
  return await response.json() as T;
}
export const quoteCart=async(items:QuoteLine[],coupon:string)=>isPages
  ? quotePagesCart(items,coupon) : (await request<CartQuote>('quote',undefined,{items,coupon}))!;
type CatalogState={items:ShopProduct[];status:'loading'|'ready'|'error';revision:string};
let snapshot:CatalogState={items:[],status:'loading',revision:''};
let pending:Promise<void>|undefined;
const subscribers=new Set<()=>void>();
function update(next:CatalogState){snapshot=next;subscribers.forEach(fn=>fn());}
export function refreshCatalog(){
  if(pending) return pending;
  pending=(async()=>{
    try{
      if(isPages){
        const {products}=await loadPagesCatalog();
        update({items:products,status:'ready',revision:'pages'});
        return;
      }
      const {revision}=(await request<{revision:string}>('revision'))!;
      if(revision===snapshot.revision&&snapshot.status==='ready') return;
      const {products}=(await request<{products:ShopProduct[]}>('list'))!;
      update({items:products,status:'ready',revision});
    } catch {
      if(snapshot.status!=='error') update({items:[],status:'error',revision:''});
    }
  })().finally(()=>{pending=undefined;});
  return pending;
}
let endWatch:()=>void;
function subscribe(fn:()=>void) {
  subscribers.add(fn);
  if(isPages){
    if(snapshot.status!=='ready')void refreshCatalog();
    return ()=>{subscribers.delete(fn);};
  }
  if(subscribers.size===1){
    void refreshCatalog();
    const refresh=()=>{if(document.visibilityState==='visible')void refreshCatalog();};
    const timer=window.setInterval(refresh,4000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('focus',refresh);
    window.addEventListener('pageshow',refresh);
    endWatch=()=>{
      clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('focus',refresh);
      window.removeEventListener('pageshow',refresh);
    };
  }
  return ()=>{subscribers.delete(fn);if(!subscribers.size)endWatch();};
}
const idleSubscribe=()=>()=>{};
export const useCatalog=(enabled=true)=>useSyncExternalStore(enabled?subscribe:idleSubscribe,()=>snapshot);
export function useProductDetail(slug:string){
  const {revision,status}=useCatalog();
  const [result,setResult]=useState<{slug:string;revision:string;product:ProductDetail|null;failed?:boolean}>();
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    const load=async()=>{
      if(!isPages)return (await request<{product:ProductDetail}>('detail',new URLSearchParams({slug})))?.product??null;
      const {products,aliases}=await loadPagesCatalog();
      return products.find(product=>product.slug===aliases[slug.split('--')[0]])??null;
    };
    if(status==='ready')void load().then(product=>{
      if(active)setResult({slug,revision,product});
    }).catch(()=>{if(active)setResult({slug,revision,product:null,failed:true});});
    return()=>{active=false;};
  },[slug,revision,status,attempt]);
  const current=result?.slug===slug&&result.revision===revision?result:null;
  return {product:status==='ready'?(current??(result?.slug===slug?result:null))?.product:null,unavailable:current?.product===null&&!current.failed,
    pending:status==='loading'||(status==='ready'&&!current),error:status==='error'||current?.failed,
    retry:()=>{setAttempt(n=>n+1);void refreshCatalog();}};
}
