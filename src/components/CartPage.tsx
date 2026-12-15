import {isPages,pageHref} from '../deployment';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowLeft,ArrowRight,ShoppingBag,Minus,Plus,Check,Truck} from 'lucide-react';
import {useCart} from '../cart/CartContext';
import {cartConfig,money,type CartLine} from '../cart/model';
import {cartIdFor,productHref} from '../shop/catalog';
import {useCatalog} from '../products/public-service';
import type {QuotedLine} from '../products/public-model';
import {ProductCard} from './Sections';
import {CheckoutLoginDialog} from './CheckoutLoginDialog';
import {CheckoutSteps} from './CheckoutSteps';
import {emptyCartMessage, memberUnavailable, promotionMessage, stockMessage} from '../member/login-service';
import {useCartCheckout} from '../cart/useCartCheckout';
import './cart.css';

type Line=QuotedLine;
const notify=(detail:string)=>window.dispatchEvent(new CustomEvent('notice',{detail}));

function QuantitySelector({item}:{item:Line}){
  const {setQuantity}=useCart();
  return <div className="cart-quantity" role="group" aria-label={`${item.name} 數量`}>
    <button aria-label={`減少 ${item.name} 數量`} disabled={item.quantity<=1} onClick={()=>setQuantity(item.id,item.quantity-1)}><Minus size={14}/></button>
    <output aria-label={`${item.name} 目前數量`}>{item.quantity}</output>
    <button aria-label={`增加 ${item.name} 數量`} disabled={item.quantity>=item.stock} onClick={()=>setQuantity(item.id,item.quantity+1)}><Plus size={14}/></button>
  </div>;
}
function CartItem({item,onRemove}:{item:Line;onRemove:(line:Line)=>void}){
  return <li className="cart-item">
    <a className={`cart-image product-image ${item.color}`} href={item.slug?pageHref(productHref(item)):undefined}><img src={item.image} alt={`${item.name}（示意圖）`} width="140" height="140"/></a>
    <div className="cart-item-info"><a className="cart-item-name" href={item.slug?pageHref(productHref(item)):undefined}>{item.name}</a><p>顏色：{item.colorName}{item.size&&` ／ 尺寸：${item.size}`}</p><div className="cart-unit-price">{money(item.price)}{item.originalPrice&&<del>{money(item.originalPrice)}</del>}</div>
      {item.priceChanged&&<p role="status">商品價格已更新</p>}{item.unavailable?<p className="cart-stock" role="alert">{item.unavailable==='product'?'此商品目前已下架':'此規格目前無法購買'}</p>:item.stock===0?<p className="cart-stock" role="alert">此規格目前已售完</p>:item.quantity>item.stock?<p className="cart-stock" role="alert">目前庫存不足，請調整購買數量。</p>:item.stock<=3&&<p className="cart-stock">僅剩 {item.stock} 件</p>}
      {!item.unavailable&&<QuantitySelector item={item}/>}
    </div>
    <div className="cart-item-end"><span className="cart-item-subtotal"><small>小計</small>{money(item.subtotal)}</span><button className="cart-text-button" aria-label={`移除 ${item.name}`} onClick={()=>onRemove(item)}>移除</button></div>
  </li>;
}
function CouponInput(){
  const {state,setCoupon}=useCart();const [code,setCode]=useState('');const [error,setError]=useState('');
  return <section className="cart-coupon"><h2><label htmlFor="coupon">優惠代碼</label></h2>
    <form onSubmit={e=>{e.preventDefault();const normalized=code.trim().toUpperCase();if(Object.hasOwn(cartConfig.coupons,normalized)){setCoupon(normalized);setError('');setCode('');}else setError('此優惠代碼無效或已過期');}}>
      <input id="coupon" value={code} onChange={e=>{setCode(e.target.value);setError('');}} placeholder="請輸入優惠代碼" autoComplete="off" maxLength={40} aria-invalid={!!error} aria-describedby="coupon-feedback coupon-demo"/><button className="cart-outline" type="submit">套用</button>
    </form>
    <div id="coupon-feedback" role="status">{error&&<p className="cart-feedback">{error}</p>}{state.coupon&&<p className="cart-coupon-applied"><Check size={15}/><span>{state.coupon} 優惠代碼已套用</span><button className="cart-text-button" onClick={()=>{setCoupon('');setError('');}}>取消</button></p>}</div>
    <p className="cart-fineprint" id="coupon-demo">示範優惠：輸入 WELCOME100 折抵 NT$100。</p>
  </section>;
}
function FreeShippingProgress(){
  const {summary:s}=useCart();
  return <section className="cart-shipping" aria-label="免運進度"><div><Truck size={19} strokeWidth={1.4}/><p aria-live="polite">{s.freeShipping?'恭喜！此訂單已享免運':<>再消費 <strong>{money(s.shippingRemaining)}</strong> 即享免運</>}</p></div><progress aria-label="免運門檻達成進度" max={cartConfig.freeShippingThreshold} value={Math.min(s.total,cartConfig.freeShippingThreshold)}/><p className="cart-fineprint">折扣後滿 {money(cartConfig.freeShippingThreshold)} 免運。</p></section>;
}
function OrderSummary({checkout}:{checkout:ReactNode}){
  const {summary:s,state}=useCart();
  return <aside className="cart-summary"><h2>訂單摘要<span>ORDER SUMMARY</span></h2><dl><div><dt>商品小計</dt><dd>{money(s.subtotal)}</dd></div>{s.promotions.map((p,i)=><div key={i}><dt>{p.label}</dt><dd>−{money(p.amount)}</dd></div>)}<div><dt>優惠折扣{state.coupon&&<small>{state.coupon}</small>}</dt><dd>{s.couponDiscount?`−${money(s.couponDiscount)}`:money(0)}</dd></div><div><dt>運費</dt><dd>{s.freeShipping?'免運':'結帳時計算'}</dd></div><div className="cart-total"><dt>預估總計</dt><dd aria-live="polite">{money(s.total)}</dd></div></dl><p className="cart-fineprint">{s.freeShipping?'本訂單已達免運門檻。':'預估總計尚未包含運費。'}</p>{checkout}{s.promotionConflict?<p className="cart-feedback" role="alert">購物車內含特價商品。此優惠代碼的合併規則尚未開放，請先取消代碼。</p>:!s.canCheckout&&<p className="cart-feedback" role="alert">{stockMessage}</p>}<p className="cart-summary-note">目前為購物流程預覽，尚未開放付款。</p></aside>;
}
function ProductRecommendations(){
  const {add,summary,status}=useCart();
  const {items}=useCatalog();
  return <section className="cart-recommendations"><div className="section-title"><h2>YOU MAY ALSO LIKE</h2><p>你可能也喜歡</p></div><div className="product-grid">{items.slice(0,4).map(p=>{const variant=p.colors.find(v=>v.stock>0),id=variant?cartIdFor(p,variant.id):'';const full=!variant||(summary.lines.find(i=>i.id===id)?.quantity||0)>=variant.stock;return <div key={p.id}><ProductCard product={p} formatPrice={money}/><button className="cart-add cart-outline" disabled={full||status!=='ready'} onClick={()=>{void add(id,1,variant?.price).then(success=>notify(success?`已加入「${p.name}」`:'目前無法加入，請再確認商品庫存。'));}}>{full?'已達可購買數量':<><Plus size={15}/>加入購物車</>}</button></div>;})}</div></section>;
}
function EmptyCartState(){return <section className="cart-empty"><ShoppingBag size={38} strokeWidth={1}/><p className="eyebrow">YOUR CART IS EMPTY</p><h2>購物車是空的</h2><p>{emptyCartMessage}</p><a href={pageHref("/shop")} className="button">開始逛逛<ArrowRight size={16}/></a></section>;}
function LoadingSkeleton(){return <div className="cart-loading" role="status" aria-label="購物車載入中"><div/><div/><span>正在載入購物車…</span></div>;}
export function CartPage(){
  const cart=useCart();const {summary:s}=cart;const [removed,setRemoved]=useState<(CartLine&{name:string})|null>(null);
  const {proceed,checking,prompt,close,error,sessionUnavailable}=useCartCheckout();
  const checkoutTrigger=useRef<HTMLButtonElement>(null);
  const [returnNotice] = useState(() => new URLSearchParams(location.search).get('checkout'));
  useEffect(() => {
    if (!returnNotice) return;
    const url = new URL(location.href);
    url.searchParams.delete('checkout');
    history.replaceState(history.state,'',url);
  }, [returnNotice]);
  useEffect(()=>{setRemoved(null);},[cart.owner]);

  const checkout = <button className="button cart-checkout" type="button"
    disabled={checking || cart.status !== 'ready' || !s.canCheckout || Boolean(cart.state.review)} onClick={event=>{checkoutTrigger.current=event.currentTarget;void proceed();}}>
    {isPages ? '預覽結帳' : sessionUnavailable ? '暫時無法確認會員狀態' : checking ? '確認會員狀態中…' : '前往結帳'}<ArrowRight size={17}/>
  </button>;
  useEffect(()=>{const title=document.title;document.title='購物車 | WHOSE BAG';const meta=document.createElement('meta');meta.name='robots';meta.content='noindex, nofollow';document.head.appendChild(meta);return()=>{document.title=title;meta.remove();};},[]);
  useEffect(()=>{document.body.classList.toggle('cart-has-items',s.count>0);return()=>document.body.classList.remove('cart-has-items');},[s.count]);
  useEffect(()=>{if(!removed)return;const timer=setTimeout(()=>setRemoved(null),8000);return()=>clearTimeout(timer);},[removed]);
  return <div className="cart-page"><div className="cart-title"><p className="eyebrow">SHOPPING CART</p><h1>購物車</h1></div><div className="container cart-container"><nav className="cart-breadcrumb" aria-label="麵包屑"><a href={pageHref("/")}>首頁</a><span aria-hidden="true">/</span><span aria-current="page">購物車</span></nav>
    <CheckoutSteps current={1}/>
    {(error || sessionUnavailable) && <p className="cart-error" role="alert">{error || memberUnavailable}</p>}
    {cart.state.review && <div className="cart-error">
      {cart.state.review.stock && <p role="status">{stockMessage}</p>}
      {cart.state.review.promotion && <p role="status">{promotionMessage}</p>}
      <button className="cart-text-button" type="button" onClick={cart.acknowledgeReview}>確認購物車更新</button>
    </div>}
    {returnNotice === "price" && <p className="cart-error" role="status">商品價格已更新，請確認購物車內容後再繼續結帳。</p>}
    {returnNotice === "stock" && s.canCheckout && <p className="cart-error" role="status">{stockMessage}</p>}
    {returnNotice === "empty" && s.count > 0 && <p className="cart-error" role="status">{emptyCartMessage}</p>}
    {cart.saveError&&<p className="cart-error" role="alert">瀏覽器無法儲存購物車；重新整理後可能不會保留本次變更。</p>}
    {cart.status==='loading'?<LoadingSkeleton/>:cart.status==='error'?<section className="cart-empty" role="alert"><h2>目前無法載入購物車，請稍後再試。</h2><button className="cart-outline" onClick={cart.reload}>重新載入</button>{cart.storageStatus==='error'&&<button className="cart-text-button" onClick={cart.reset}>清除損壞資料並重新開始</button>}</section>:s.lines.length===0?<EmptyCartState/>:<div className="cart-layout"><div className="cart-items-panel"><div className="cart-list-heading"><h2>我的購物車 <span>（{s.count} 件）</span></h2><span>商品小計</span></div><ul className="cart-items">{s.lines.map(item=><CartItem key={`${item.id}-${item.variant}`} item={item} onRemove={line=>{cart.remove(line.id);setRemoved(line);}}/>)}</ul><CouponInput/><FreeShippingProgress/></div><OrderSummary checkout={checkout}/><a className="text-link cart-continue" href={pageHref("/shop")}><ArrowLeft size={16}/>繼續購物</a></div>}
    <ProductRecommendations/>
    {prompt && <CheckoutLoginDialog onClose={close} triggerRef={checkoutTrigger}/>}
  </div>{cart.status==='ready'&&s.count>0&&<div className="cart-mobile-checkout"><div><span>預估總計</span><strong>{money(s.total)}</strong></div>{checkout}</div>}{removed&&<div className="cart-undo" role="status"><span>已移除「{removed.name}」</span><button onClick={()=>{cart.restore(removed);setRemoved(null);notify('已復原商品');}}>復原</button></div>}</div>;
}

