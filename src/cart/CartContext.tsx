import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {CART_KEY,cartRepository,emptyQuote,emptyCart,quotedVariantQuantity,type CartState,type CartLine} from './model';
import {quoteCart,useCatalog} from '../products/public-service';
import type {CartQuote} from '../products/public-model';
import {useMember} from '../member/MemberAuth';
import {storefrontPath} from '../deployment';

async function withCartLock<T>(operation:()=>T) {
  return navigator.locks ? navigator.locks.request(CART_KEY,operation) : operation();
}

function useCartStore(){
  const auth = useMember();
  const owner = auth?.isSignedIn ? auth.result?.member?.id ?? null : null;
  const waiting = Boolean(auth?.isSignedIn && !auth.result);
  const [loaded,setLoaded]=useState<{owner:string|null;state:CartState;status:'ready'|'error'}>();
  const [saveError,setSaveError]=useState(false);
  const scope = useRef({owner,waiting});
  useLayoutEffect(()=>{
    scope.current = {owner,waiting};
  },[owner,waiting]);
  const state = !waiting && loaded?.owner === owner ? loaded.state : emptyCart();
  const storageStatus = !waiting && loaded?.owner === owner ? loaded.status : 'loading';
  const [quoted,setQuoted]=useState<{key:string;summary?:CartQuote;error?:true}>();
  const key=JSON.stringify([owner,state.items,state.coupon]);
  const sessionKey=useRef(key);
  useLayoutEffect(()=>{sessionKey.current=key;},[key]);
  const {revision}=useCatalog(state.items.length>0&&/^\/(cart|checkout)$/.test(storefrontPath()));
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    if(storageStatus!=='ready')return;
    let active=true;
    let sequence=0;
    const update=()=>{
      const request=++sequence;
      void (state.items.length?quoteCart(state.items,state.coupon):Promise.resolve(emptyQuote())).then(summary=>{
        if(active&&request===sequence)setQuoted({key,summary});
      }).catch(()=>{if(active&&request===sequence)setQuoted({key,error:true});});
    };
    update();
    const visible=()=>{if(!document.hidden)update();};
    const timer=window.setInterval(visible,12000);
    window.addEventListener('focus',visible);
    window.addEventListener('pageshow',visible);
    return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',visible);window.removeEventListener('pageshow',visible);};
  },[key,storageStatus,refresh,revision]);
  const status=storageStatus!=='ready'?storageStatus:quoted?.key!==key?'loading':quoted.error?'error':'ready';
  async function verify(){
    const summary=await quoteCart(state.items,state.coupon);
    if(sessionKey.current!==key)return null;
    setQuoted({key,summary});
    return summary;
  }
  async function reload(){
    const current = scope.current;
    setRefresh(n=>n+1);
    try {
      await withCartLock(()=>{
        if (scope.current !== current || current.waiting) return;
        setLoaded({owner:current.owner,state:cartRepository.load(current.owner),status:'ready'});
      });
    } catch {
      if (scope.current === current) setLoaded({owner:current.owner,state:emptyCart(),status:'error'});
    }
  }
  useEffect(()=>{
    if(waiting)return;
    void reload();
    const sync=(e:StorageEvent)=>{if(e.key===CART_KEY||e.key===null)void reload();};
    window.addEventListener('storage',sync);
    return()=>window.removeEventListener('storage',sync);
  },[owner,waiting]);
  async function persist(operation:()=>CartState) {
    const current = scope.current;
    try {
      await withCartLock(()=>{
        if (scope.current !== current || current.waiting || current.owner !== owner) return;
        setLoaded({owner,state:operation(),status:'ready'});
        setSaveError(false);
      });
    } catch { if (scope.current === current) setSaveError(true); }
  }
  function setState(change:(previous:CartState)=>CartState) {
    if(storageStatus==='ready')void persist(()=>cartRepository.update(owner,change));
  }
  async function add(id:string,quantity=1,seenPrice?:number){
    if(status!=='ready'||!Number.isSafeInteger(quantity)||quantity<1)return false;
    const current=scope.current;
    try {
      return await withCartLock(async ()=>{
        if(scope.current!==current||current.waiting)return false;
        const previous=cartRepository.load(current.owner);
        const existing=previous.items.find(i=>i.id===id);
        const desired=(existing?.quantity??0)+quantity;
        if(desired>999||(!existing&&previous.items.length>=100))return false;
        const line:CartLine={id,variant:'default',quantity:desired,seenPrice:existing?.seenPrice??seenPrice};
        const items=existing?previous.items.map(i=>i===existing?line:i):[...previous.items,line];
        const quote=await quoteCart(items,previous.coupon);
        const matched=quote.lines.find(i=>i.id===id);
        if(scope.current!==current||!matched||matched.unavailable||
          quotedVariantQuantity(quote.lines,matched.slug,id.split('--')[1]??'default')>matched.stock||
          (seenPrice!==undefined&&seenPrice!==matched.price))return false;
        line.seenPrice??=matched.price;
        const next=cartRepository.update(current.owner,()=>({...previous,items}));
        setLoaded({owner:current.owner,state:next,status:'ready'});
        setSaveError(false);
        return true;
      });
    } catch {if(scope.current===current)setSaveError(true);return false;}
  }
  const setQuantity=(id:string,quantity:number)=>setState(prev=>({...prev,items:prev.items.map(i=>i.id===id?{...i,quantity:Math.max(1,Math.min(999,quantity))}:i)}));
  const remove=(id:string)=>setState(prev=>({...prev,items:prev.items.filter(i=>i.id!==id)}));
  const restore=(line:CartLine)=>setState(prev=>({...prev,items:prev.items.some(i=>i.id===line.id)?prev.items.map(i=>i.id===line.id?{...i,quantity:Math.min(999,i.quantity+line.quantity)}:i):[...prev.items,line]}));
  const setCoupon=(coupon:string)=>setState(prev=>({...prev,coupon}));
  const reset=()=>void persist(()=>cartRepository.reset(owner));
  const consumeOrder=(id:string,identity:string)=>owner&&persist(()=>cartRepository.consumeOrder(owner,id,identity));
  const acknowledgeReview=()=>setState(previous=>({...previous,review:undefined}));
  return {owner,state,summary:quoted?.key===key?quoted.summary??emptyQuote():emptyQuote(),storageStatus,verify,status,saveError,reload,reset,consumeOrder,add,setQuantity,remove,restore,setCoupon,acknowledgeReview};
}
const CartContext=createContext<ReturnType<typeof useCartStore>|null>(null);
export function CartProvider({children}:{children:ReactNode}){return <CartContext.Provider value={useCartStore()}>{children}</CartContext.Provider>;}
export function useCart(){const value=useContext(CartContext);if(!value)throw new Error('Missing CartProvider');return value;}

