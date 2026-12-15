import {commerceConfig,summarizeQuote,type QuoteLine,type QuotedLine} from '../products/public-model';

export type CartLine=QuoteLine;
type CartReview = {stock?:true; promotion?:true};
export type CartState = {items:CartLine[]; coupon:string; review?:CartReview};
export const CART_KEY=import.meta.env?.MODE==='github-pages'?'whosebag.pages.cart.v1':'whosebag.cart.v1';
export const cartConfig=commerceConfig;
export const emptyCart=():CartState=>({items:[],coupon:''});
export function parseCart(raw:string|null):CartState {
  if(raw===null)return emptyCart();
  const value=JSON.parse(raw);
  if(!value||!Array.isArray(value.items)||typeof value.coupon!=='string')throw new Error('Invalid cart');
  const items:CartLine[]=[];
  for(const line of value.items){
    if(!line||!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>999)throw new Error('Invalid quantity');
    if(typeof line.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,119}$/.test(line.id)||line.variant!=='default')continue;
    const existing=items.find(p=>p.id===line.id&&p.variant===line.variant);
    if(existing)existing.quantity=Math.min(999,existing.quantity+line.quantity);
    else if(items.length<100)items.push({id:line.id,variant:line.variant,quantity:line.quantity,...(typeof line.seenPrice==='number'&&Number.isFinite(line.seenPrice)&&line.seenPrice>=0?{seenPrice:line.seenPrice}:{})});
  }
  return {items,coupon:Object.hasOwn(cartConfig.coupons,value.coupon)?value.coupon:''};
}
export function mergeCarts(member:CartState, guest:CartState):CartState {
  const merged = parseCart(JSON.stringify({items:[...member.items,...guest.items],coupon:guest.coupon || member.coupon}));
  const review = {...member.review,...guest.review};
  return review.stock || review.promotion ? {...merged,review} : merged;
}

type StoredCarts = CartState & {members?:Record<string,CartState>; consumedOrders?:string[]};
export const cartIdentity = (items:Pick<CartLine,'id'|'variant'|'quantity'>[],coupon:string) =>
  JSON.stringify([coupon,items.map(({id,variant,quantity})=>[id,variant,quantity]).sort()]);

export function quotedVariantQuantity(lines:QuotedLine[],slug:string,variantId:string):number {
  return lines.reduce((total,line)=>line.slug===slug&&(line.id.split('--')[1]??'default')===variantId
    ?total+line.quantity:total,0);
}
function readCarts():StoredCarts {
  const raw = localStorage.getItem(CART_KEY);
  return raw === null ? emptyCart() : JSON.parse(raw);
}
function memberCart(carts:StoredCarts, owner:string) {
  return reviewStoredCart(carts.members?.[owner] ?? emptyCart());
}
function reviewStoredCart(saved:CartState):CartState {
  const cart = parseCart(JSON.stringify(saved));
  const review:CartReview = {...saved.review};

  if (saved.coupon && !cart.coupon) review.promotion = true;
  return review.stock || review.promotion ? {...cart,review} : cart;
}
export const cartRepository = {
  load(owner:string|null = null) {
    const carts = readCarts();
    const guest = reviewStoredCart(carts);
    if (!owner) return guest;
    const current = memberCart(carts, owner);
    if (!guest.items.length && !guest.coupon && !guest.review) return current;
    const merged = mergeCarts(current, guest);
    // Commit consumption and transfer together so a reload cannot repeat the merge.
    localStorage.setItem(CART_KEY, JSON.stringify({...carts,...emptyCart(),review:undefined,members:{...carts.members,[owner]:merged}}));
    return merged;
  },
  update(owner:string|null, change:(state:CartState)=>CartState) {
    const carts = readCarts();
    const current = owner ? memberCart(carts,owner) : reviewStoredCart(carts);
    const next = change(current);
    const updated = owner ? {...carts,members:{...carts.members,[owner]:next}} : {...next,members:carts.members,consumedOrders:carts.consumedOrders};
    localStorage.setItem(CART_KEY, JSON.stringify(updated));
    return next;
  },
  reset(owner:string|null) {
    let carts:StoredCarts;
    try { carts = readCarts() ?? emptyCart(); }
    catch { carts = emptyCart(); }
    const updated = owner ? {...carts,members:{...carts.members,[owner]:emptyCart()}} : {...emptyCart(),members:carts.members,consumedOrders:carts.consumedOrders};
    localStorage.setItem(CART_KEY, JSON.stringify(updated));
    return emptyCart();
  },
  consumeOrder(owner:string,id:string,identity:string) {
    const carts=readCarts(), current=memberCart(carts,owner);
    const consumed=carts.consumedOrders??[];
    if (consumed.includes(id)) return current;
    const next=cartIdentity(current.items,current.coupon)===identity?emptyCart():current;
    localStorage.setItem(CART_KEY,JSON.stringify({...carts,members:{...carts.members,[owner]:next},consumedOrders:[...consumed.slice(-99),id]}));
    return next;
  },
};
export const emptyQuote=()=>summarizeQuote([], '');
export const money=(value:number)=>`NT$${value.toLocaleString('en-US')}`;

