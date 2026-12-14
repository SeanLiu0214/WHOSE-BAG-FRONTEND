import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useCart} from '../cart/CartContext';
import {cartIdentity,money} from '../cart/model';
import {completePath,orderHref,paymentLabel,paymentPath,productSpecification,type AtmAccount,type Bank,type Order} from '../cart/checkout-model';
import {checkoutRequest} from '../cart/checkout-service';
import {clearSubmittedDraft} from '../cart/checkout-draft';

type Props={step:3|4;orderId:string;memberId:string;getToken:()=>Promise<string|null>;recheck:()=>void};
const taipei=new Intl.DateTimeFormat('zh-TW',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Taipei'});
const expired=(atm:AtmAccount)=>Date.parse(atm.expiresAt)<=Date.now();

function AtmDetails({atm}:{atm:AtmAccount}) {
  return <dl className="checkout-order-data" aria-label="轉帳資訊">
    <div><dt>收款銀行</dt><dd>{atm.bank.name}</dd></div>
    <div><dt>銀行代碼</dt><dd>{atm.bank.code}</dd></div>
    <div><dt>虛擬帳號</dt><dd className="checkout-account">{atm.account}</dd></div>
    <div><dt>應繳金額</dt><dd>{money(atm.amount)}</dd></div>
    <div><dt>繳費期限</dt><dd><time dateTime={atm.expiresAt}>{taipei.format(new Date(atm.expiresAt))}（台灣時間）</time></dd></div>
  </dl>;
}

function OrderInfo({order}:{order:Order}) {
  return <section className="checkout-panel" aria-labelledby="checkout-order-info">
    <h2 id="checkout-order-info">訂單資訊</h2>
    <dl className="checkout-order-data">
      <div><dt>訂單編號</dt><dd>{order.number}</dd></div>
      <div><dt>商店名稱</dt><dd>WHOSE BAG 官網</dd></div>
    </dl>
    <ul className="checkout-order-lines">
      {order.quote.lines.map(line=><li key={line.id+'/'+line.variant}>
        <div><strong>{line.name}</strong><small>貨號 {line.code||line.slug||line.id}　{productSpecification(line)}</small></div>
        <span>數量 {line.quantity}</span><span>小計 {money(line.subtotal)}</span>
      </li>)}
    </ul>
    <dl className="checkout-amounts">
      <div><dt>商品小計</dt><dd>{money(order.quote.subtotal)}</dd></div>
      {order.quote.promotions.map((promo,i)=><div key={i}><dt>{promo.label}</dt><dd>−{money(promo.amount)}</dd></div>)}
      {order.quote.couponDiscount>0&&<div><dt>優惠折抵</dt><dd>−{money(order.quote.couponDiscount)}</dd></div>}
      <div><dt>運費</dt><dd>{order.shipping?money(order.shipping):'免運'}</dd></div>
      <div className="checkout-total"><dt>實際付款金額</dt><dd>{money(order.total)}</dd></div>
    </dl>
  </section>;
}

export function CheckoutPayment({step,orderId,memberId,getToken,recheck}:Props) {
  const cart=useCart();
  const [order,setOrder]=useState<Order>();
  const [banks,setBanks]=useState<Bank[]>([]);
  const [bank,setBank]=useState('');
  const [loadError,setLoadError]=useState(false);
  const [attempt,retry]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [bankError,setBankError]=useState(false);
  const bankSelect=useRef<HTMLSelectElement>(null);
  const pending=useRef(false);

  useEffect(()=>{
    let active=true;
    let controller:AbortController;
    async function load() {
      controller?.abort();
      controller=new AbortController();
      const {signal}=controller;
      try {
        const data=await checkoutRequest(getToken,'order',{order:orderId,signal});
        if (!active || signal.aborted) return;
        if (data.error==='order_missing') location.replace('/checkout');
        else if (data.error==='unauthorized') recheck();
        else if (!data.order) setLoadError(true);
        else if (step===4 && !data.order.atm && !data.order.paidAt) location.replace(orderHref(paymentPath,orderId));
        else {
          setOrder(data.order);
          setBanks(data.banks??[]);
          setLoadError(false);
        }
      } catch {
        if (active && !signal.aborted) setLoadError(true);
      }
    }
    const refresh=()=>{if (!document.hidden && !pending.current) void load();};
    void load();
    window.addEventListener('focus',refresh);
    window.addEventListener('pageshow',refresh);
    return ()=>{
      active=false;
      controller.abort();
      window.removeEventListener('focus',refresh);
      window.removeEventListener('pageshow',refresh);
    };
  },[orderId,getToken,recheck,step,attempt]);

  const consumed=useRef('');
  useEffect(()=>{
    if (order && (order.atm || order.paidAt) && cart.owner===memberId &&
        cart.storageStatus==='ready' && consumed.current!==order.id) {
      consumed.current=order.id;
      clearSubmittedDraft(memberId,order.id);
      void cart.consumeOrder(order.id,cartIdentity(order.quote.lines,order.coupon));
    }
  },[order,cart.owner,cart.storageStatus,memberId]);

  async function issue(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !banks.length) return;
    if (!banks.some(option=>option.code===bank)) {
      setBankError(true);
      bankSelect.current?.focus();
      return;
    }
    setMessage('');
    pending.current=true;
    setBusy(true);
    try {
      const data=await checkoutRequest(getToken,'atm',{order:orderId,body:{bank}});
      if (data.order?.atm) setOrder(data.order);
      else if (data.error==='unauthorized') recheck();
      else if (data.error==='order_missing') location.replace('/checkout');
      else if (data.error==='atm_unavailable') {setBanks([]);setMessage('ATM 取號目前無法使用，請稍後重新整理查看。');}
      else setMessage('目前無法取得繳費帳號。請稍後按「取得繳費帳號」重試。');
    } catch {
      setMessage('目前無法取得繳費帳號。請稍後按「取得繳費帳號」重試。');
    } finally {
      setBusy(false);
      pending.current=false;
    }
  }

  if (loadError) return <div className="checkout-panel">
    <p role="alert">目前無法載入訂單與付款狀態。</p>
    <button className="cart-outline" type="button" onClick={()=>{setLoadError(false);retry(n=>n+1);}}>重新載入訂單</button>
  </div>;
  if (!order) return <p role="status">正在載入訂單資訊…</p>;
  const heading=order.paidAt?'付款完成':order.atm && expired(order.atm)?'訂單已建立，繳費期限已過':'訂單已建立，等待轉帳';
  const paymentStatus=order.paidAt?'付款完成':order.atm && expired(order.atm)?'繳費期限已過':'等待轉帳';
  return <div className="checkout-order">
    {order.test&&<p className="checkout-error" role="status">測試訂單，請勿轉帳。</p>}
    {step===4?<section className="checkout-panel">
      <h2>{heading}</h2>
      <dl className="checkout-order-data">
        <div><dt>訂單編號</dt><dd>{order.number}</dd></div>
        <div><dt>應付金額</dt><dd>{money(order.total)}</dd></div>
        <div><dt>付款方式</dt><dd>{paymentLabel}</dd></div>
        <div><dt>付款狀態</dt><dd>{paymentStatus}</dd></div>
      </dl>
      {order.atm&&<AtmDetails atm={order.atm}/>}
      {order.atm&&!order.paidAt&&expired(order.atm)&&<p className="checkout-note">請聯絡客服確認後續付款方式。</p>}
      <div className="checkout-actions">
        <a className="button checkout-secondary" href="/shop">繼續選購</a>
        {!order.paidAt&&<button className="button checkout-primary" onClick={()=>retry(n=>n+1)}>更新付款狀態</button>}
      </div>
    </section>:<>
      <OrderInfo order={order}/>
      <section className="checkout-panel" aria-labelledby="checkout-payment-method">
        <h2 id="checkout-payment-method">付款方式</h2>
        <div className="checkout-payment-layout">
          <div>
            <h3>ATM 虛擬帳號</h3>
            {order.atm?<div aria-live="polite">
              <p className="checkout-status">{heading}</p>
              <AtmDetails atm={order.atm}/>
              {!order.paidAt&&!expired(order.atm)&&<p className="checkout-note">請在期限內依顯示金額轉帳，也可使用其他金融機構跨行轉帳。</p>}
              {!order.paidAt&&expired(order.atm)&&<p className="checkout-note">請聯絡客服確認後續付款方式。</p>}
              <a className="button checkout-primary" href={orderHref(completePath,order.id)}>前往完成訂購</a>
            </div>:<form onSubmit={event=>void issue(event)} noValidate aria-busy={busy}>
              <p className="checkout-note">選擇銀行並取得專屬繳費帳號後，請於期限內使用 ATM 或網路銀行轉帳。</p>
              <div className="checkout-field"><label htmlFor="checkout-bank">銀行</label>
                <select id="checkout-bank" ref={bankSelect} value={bank} disabled={busy||!banks.length} required aria-invalid={bankError}
                  aria-describedby={bankError?'checkout-bank-error':undefined} onChange={event=>{setBank(event.target.value);setBankError(false);setMessage('');}}>
                  <option value="">請選擇銀行</option>{banks.map(bank=><option key={bank.code} value={bank.code}>{bank.name}</option>)}
                </select>
              </div>
              {bankError&&<p className="checkout-error" id="checkout-bank-error" role="alert">請先選擇銀行。</p>}
              {message&&<p className="checkout-error" role="alert">{message}</p>}
              {!banks.length&&!message&&<p className="checkout-error" role="status">ATM 取號目前尚未開放。</p>}
              <button className="button checkout-primary" type="submit" disabled={busy||!banks.length}>{busy?'正在取得帳號…':'取得繳費帳號'}</button>
            </form>}
          </div>
          <div className="checkout-qr-space" aria-hidden="true"/>
        </div>
      </section>
    </>}
  </div>;
}
