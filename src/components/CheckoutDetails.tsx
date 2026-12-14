import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {useCart} from '../cart/CartContext';
import {cartIdentity,money} from '../cart/model';
import {homeShipping,orderHref,orderIdValid,payable,paymentLabel,paymentPath,productSpecification,quoteVersion,
  validAmount,validateDraft,type CheckoutDraft,type ErrorField,type Errors,type Rates} from '../cart/checkout-model';
import {checkoutRequest} from '../cart/checkout-service';
import {applySavedRecipient,readCheckoutDraft,recipientFields,saveCheckoutDraft} from '../cart/checkout-draft';
import {districts,postalCode} from '../cart/taiwan-postcodes';
import type {Member} from '../member/MemberAuth';
import type {CartQuote} from '../products/public-model';

type Props={member:Member;session:string;getToken:()=>Promise<string|null>;signInAgain:()=>Promise<void>};
type Feedback={text:string;action?:'cart'|'rates'|'address'|'login'|'contact'};
const fieldOrder:ErrorField[]=['payment','delivery','name','phone','county','district','postal','address','invoice','taxId','company','note'];
const reviewText='商品價格、優惠、庫存或運費已更新，請確認最新明細與金額後再送出。';
const unavailableText='目前無法完成結帳，請稍後在此頁重試。';

function newAttempt() {
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

function ShoppingDetails({quote,open,toggle}:{quote:CartQuote;open:boolean;toggle:()=>void}) {
  const columns=['商品縮圖','商品名稱與貨號','規格','售價','單價','數量','小計'];
  return <section className="checkout-panel" aria-labelledby="shopping-heading">
    <div className="checkout-panel-heading">
      <h2 id="shopping-heading">購物明細</h2>
      <button className="cart-outline checkout-toggle" aria-expanded={open} aria-controls="checkout-items" type="button" onClick={toggle}>
        {open?'隱藏購物明細 −':'查看購物明細 ＋'}
      </button>
    </div>
    <div id="checkout-items" hidden={!open}>
      <table className="checkout-items" role="table" aria-label="購物明細">
        <thead role="rowgroup"><tr role="row">{columns.map(label=><th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
        <tbody role="rowgroup">{quote.lines.map(line=>{
          const cells=[
            <img src={line.image} alt="" width="68" height="68"/>,
            <>{line.name}<small>貨號 {line.code||line.slug||line.id}</small></>,
            productSpecification(line),money(line.originalPrice??line.price),money(line.price),line.quantity,money(line.subtotal),
          ];
          return <tr role="row" key={line.id+'/'+line.variant}>{cells.map((cell,index)=><td role="cell" key={columns[index]}>
            <span className="checkout-mobile-label" aria-hidden="true">{columns[index]}</span>{cell}
          </td>)}</tr>;
        })}</tbody>
      </table>
      <p className="checkout-item-summary">{quote.lines.length} 項商品，共 {quote.count} 件　商品小計 <strong>{money(quote.subtotal)}</strong></p>
    </div>
  </section>;
}

export function CheckoutDetails({member,session,getToken,signInAgain}:Props) {
  const cart=useCart();
  const [form,setForm]=useState(()=>readCheckoutDraft(member.id,session,{name:member.name,phone:member.phone??''}));
  const {draft}=form;
  const [rates,setRates]=useState<Rates>();
  const [rateState,setRateState]=useState<'loading'|'ready'|'failed'|'session'>('loading');
  const [recipientState,setRecipientState]=useState<'loading'|'saved'|'empty'|'failed'>('loading');
  const [ratesAttempt,reloadRates]=useState(0);
  const [errors,setErrors]=useState<Errors>({});
  const [feedback,setFeedback]=useState<Feedback>();
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  const cartKey=cartIdentity(cart.state.items,cart.state.coupon);
  const [refreshed,setRefreshed]=useState<{key:string; original:CartQuote; quote:CartQuote}>();
  const quote=refreshed?.key===cartKey && refreshed.original===cart.summary?refreshed.quote:cart.summary;
  const shipping=homeShipping(rates??{},draft.county,draft.district,quote.freeShipping);
  const total=shipping.amount===null?null:payable(quote,shipping.amount);
  const [focusTarget,setFocusTarget]=useState<ErrorField|'feedback'|null>(null);
  const formRef=useRef<HTMLFormElement>(null);

  useEffect(()=>{
    const abort=new AbortController();
    setRateState('loading');
    void checkoutRequest(getToken,'shipping',{signal:abort.signal}).then(result=>{
      if (abort.signal.aborted) return;
      if (result.rates) {
        setRates(result.rates);
        setRateState('ready');
      } else setRateState(result.error==='unauthorized'?'session':'failed');
    }).catch(()=>{if (!abort.signal.aborted) setRateState('failed');});
    return ()=>abort.abort();
  },[getToken,ratesAttempt]);

  useEffect(()=>{
    const abort=new AbortController();
    void checkoutRequest(getToken,'recipient',{signal:abort.signal}).then(result=>{
      if (abort.signal.aborted) return;
      const {saved}=result;
      if (result.error) setRecipientState('failed');
      else if (!saved || Array.isArray(saved) || !recipientFields.some(key=>saved[key])) setRecipientState('empty');
      else {
        if (!pending.current) setForm(current=>applySavedRecipient(current,saved));
        setRecipientState('saved');
      }
    }).catch(()=>{if (!abort.signal.aborted) setRecipientState('failed');});
    return ()=>abort.abort();
  },[getToken]);

  useEffect(()=>{saveCheckoutDraft(member.id,session,form);},[member.id,session,form]);

  useEffect(()=>{
    if (!focusTarget || busy) return;
    const target=formRef.current?.querySelector<HTMLElement>('#checkout-'+focusTarget);
    target?.focus({preventScroll:true});
    (target?.closest('.checkout-error-target')??target)?.scrollIntoView({block:'center'});
    setFocusTarget(null);
  },[focusTarget,busy]);

  function change<K extends keyof CheckoutDraft>(field:K,value:CheckoutDraft[K]) {
    const next={...draft,[field]:value,...(field==='county'?{district:''}:{}),...(field==='invoice'&&value!=='company'?{company:'',taxId:''}:{})};
    const edited=recipientFields.filter(key=>key===field || (field==='county'&&key==='district') || form.edited?.includes(key));
    setForm({draft:next,edited});
    setErrors(current=>{
      const applicable=validateDraft(next).errors;
      const affected:ErrorField[]=field==='save'?[]:[field];
      if (field==='county'||field==='district') affected.push('district','postal');
      if (field==='invoice') affected.push('taxId','company');
      if (field==='delivery') affected.push(...recipientFields,'postal');
      const updated={...current};
      for (const key of affected) if (updated[key]) updated[key]=applicable[key];
      return updated;
    });
    setFeedback(undefined);
  }
  function showErrors(next:Errors) {
    setErrors(next);
    setFocusTarget(fieldOrder.find(field=>next[field])??null);
  }
  function fieldProps(field:ErrorField) {
    return {id:'checkout-'+field,'aria-invalid':!!errors[field],'aria-describedby':errors[field]?'checkout-error-'+field:undefined};
  }
  const errorFor=(field:ErrorField)=>errors[field]&&<small className="checkout-error" id={'checkout-error-'+field}>{errors[field]}</small>;
  const wrap=(field:ErrorField,label:string,control:ReactNode)=><div className="checkout-field checkout-error-target">
    <label htmlFor={'checkout-'+field}>{label}</label>{control}{errorFor(field)}
  </div>;

  function explain(text:string,action?:Feedback['action']) {
    setFeedback({text,action});
    setFocusTarget('feedback');
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setFeedback(undefined);
    const {errors: next}=validateDraft(draft);
    if (Object.keys(next).length) return showErrors(next);
    setErrors({});
    if (!quote.canCheckout || cart.state.review) {
      setOpen(true);
      return explain('購物車內有商品庫存或優惠異動，請返回購物車確認。','cart');
    }
    if (shipping.amount===null) {
      if (rateState==='session') return explain('登入狀態已失效。請重新登入後繼續結帳。','login');
      if (rateState==='loading') return explain('正在確認宅配運費，請稍候再送出。');
      if (rateState==='failed') return explain('暫時無法取得宅配運費，請重新載入運費後再試。','rates');
      return explain(shipping.message+'請確認配送地區，或聯絡客服查詢宅配。','address');
    }
    if (total===null || !validAmount(total)) return explain('目前無法確認應付金額，請返回購物車核對價格及優惠。','cart');
    pending.current=true;
    setBusy(true);
    let navigating=false;
    try {
      const reuse=form.cartKey===cartKey;
      const attempt=(reuse?form.attempt:undefined)??newAttempt();
      const submitted={...form,attempt,cartKey,orderId:reuse?form.orderId:undefined};
      setForm(submitted);
      saveCheckoutDraft(member.id,session,submitted);
      const {company,taxId,...details}=draft;
      const result=await checkoutRequest(getToken,'create',{body:{
        draft:details.invoice==='company'?{...details,company,taxId}:details,
        attempt,items:cart.state.items,coupon:cart.state.coupon,expected:quoteVersion(quote,shipping.amount),
      }});
      if (result.order && orderIdValid(result.order.id)) {
        const completed={...submitted,orderId:result.order.id};
        setForm(completed);
        saveCheckoutDraft(member.id,session,completed);
        location.assign(orderHref(paymentPath,result.order.id));
        navigating=true;
        return;
      }
      if (result.error==='unauthorized') explain('登入狀態已失效。請重新登入後繼續結帳。','login');
      else if (result.error==='email_unverified') explain('請先完成會員電子郵件驗證，再返回結帳。','login');
      else if (result.error==='forbidden') explain('目前會員帳號無法結帳，請聯絡客服確認。','contact');
      else if (result.error==='origin') explain('目前頁面無法提交訂單，請返回購物車重新進入結帳。','cart');
      else if (result.fields && Object.keys(result.fields).length) showErrors(result.fields);
      else if (result.quote && result.rates) {
        setRates(result.rates);
        setRateState('ready');
        setRefreshed({key:cartKey,original:cart.summary,quote:result.quote});
        setOpen(true);
        if (result.error==='shipping') explain('此地址的運費或配送範圍已更新，請確認收件地區或聯絡客服。','address');
        else if (result.error==='stock') explain('部分商品目前庫存不足，請返回購物車調整數量。','cart');
        else explain(reviewText);
      } else if (result.error==='amount') explain('目前無法確認應付金額，請返回購物車核對價格及優惠。','cart');
      else explain(unavailableText);
    } catch {
      explain(unavailableText);
    } finally {
      if (!navigating) {
        pending.current=false;
        setBusy(false);
      }
    }
  }

  return <form className="checkout-form" ref={formRef} onSubmit={event=>void submit(event)} noValidate aria-busy={busy}>
    <ShoppingDetails quote={quote} open={open} toggle={()=>setOpen(!open)}/>
    <fieldset className="checkout-form-fields" disabled={busy}>
      <fieldset className="checkout-panel checkout-options checkout-error-target"><legend>付款方式</legend>
        <label><input {...fieldProps('payment')} type="radio" name="payment" value="atm" required checked={draft.payment==='atm'} onChange={()=>change('payment','atm')}/>{paymentLabel}</label>
        {errorFor('payment')}
      </fieldset>
      <fieldset className="checkout-panel checkout-options checkout-error-target"><legend>配送方式</legend>
        <label><input {...fieldProps('delivery')} type="radio" name="delivery" value="home" required checked={draft.delivery==='home'} onChange={()=>change('delivery','home')}/>宅配</label>
        {errorFor('delivery')}
        {draft.delivery==='home'&&<>
          <div className="checkout-recipient">
            <h3>常用收件資料</h3>
            {recipientState==='loading'&&<p className="checkout-note" role="status">載入常用收件資料中…</p>}
            {recipientState==='saved'&&<p className="checkout-note">已讀取常用收件資料，可修改本次配送內容。</p>}
            {recipientState==='failed'&&<p className="checkout-note" role="status">暫時無法讀取常用收件資料，可直接填寫</p>}
            <div className="checkout-fields checkout-contact">
              {wrap('name','收件人姓名',<input {...fieldProps('name')} required maxLength={50} autoComplete="shipping name" value={draft.name} onChange={e=>change('name',e.target.value)}/>)}
              {wrap('phone','收件人手機',<input {...fieldProps('phone')} required type="tel" maxLength={20} autoComplete="shipping tel-national" value={draft.phone} onChange={e=>change('phone',e.target.value)}/>)}
            </div>
            <fieldset className="checkout-address"><legend>收件地址</legend>
              <div className="checkout-fields checkout-region">
                {wrap('county','縣市',<select {...fieldProps('county')} required autoComplete="shipping address-level1" value={draft.county} onChange={e=>change('county',e.target.value)}>
                  <option value="">請選擇縣市</option>{Object.keys(districts).map(county=><option key={county}>{county}</option>)}
                </select>)}
                {wrap('district','鄉鎮市區',<select {...fieldProps('district')} required autoComplete="shipping address-level2" value={draft.district} disabled={!draft.county} onChange={e=>change('district',e.target.value)}>
                  <option value="">{draft.county?'請選擇鄉鎮市區':'請先選擇縣市'}</option>{Object.keys(districts[draft.county]??{}).map(area=><option key={area}>{area}</option>)}
                </select>)}
                {wrap('postal','郵遞區號',<input {...fieldProps('postal')} autoComplete="shipping postal-code" value={postalCode(draft.county,draft.district)} readOnly/>)}
              </div>
              {wrap('address','收件地址',<input {...fieldProps('address')} required maxLength={200} autoComplete="shipping street-address" value={draft.address} onChange={e=>change('address',e.target.value)}/>)}
            </fieldset>
            <label className="checkout-check"><input type="checkbox" checked={draft.save} onChange={e=>change('save',e.target.checked)}/>將本次收件資料儲存為常用資料</label>
          </div>
          <div role="status" className="checkout-shipping-result">
            {rateState==='failed'?'目前無法載入宅配運費。':rateState==='ready'?shipping.message:''}
          </div>
        </>}
      </fieldset>
      <fieldset className="checkout-panel checkout-options"><legend>發票資訊</legend>
        <div className="checkout-choice-row checkout-error-target">
          <label><input {...fieldProps('invoice')} type="radio" name="invoice" value="personal" required checked={draft.invoice==='personal'} onChange={()=>change('invoice','personal')}/>個人紙本發票</label>
          <label><input {...fieldProps('invoice')} id="checkout-invoice-company" type="radio" name="invoice" value="company" required checked={draft.invoice==='company'} onChange={()=>change('invoice','company')}/>公司戶紙本發票</label>
        </div>
        {errorFor('invoice')}
        {draft.invoice==='company'&&<div className="checkout-fields checkout-contact">
          {wrap('taxId','請輸入統一編號',<input {...fieldProps('taxId')} required inputMode="numeric" maxLength={8} value={draft.taxId} onChange={e=>change('taxId',e.target.value)}/>)}
          {wrap('company','請輸入公司抬頭',<input {...fieldProps('company')} required maxLength={100} autoComplete="organization" value={draft.company} onChange={e=>change('company',e.target.value)}/>)}
        </div>}
      </fieldset>
      <section className="checkout-panel">
        {wrap('note','備註事項（選填）',<textarea {...fieldProps('note')} rows={4} maxLength={1000} value={draft.note} onChange={e=>change('note',e.target.value)}/>)}
      </section>
    </fieldset>
    <p className="checkout-policy">下單前請先詳閱<a className="text-link" href="/faq">購物須知</a></p>
    <dl className="checkout-amounts" aria-live="polite">
      <div><dt>商品小計</dt><dd>{money(quote.subtotal)}</dd></div>
      {quote.promotions.map((promotion,i)=><div key={i}><dt>{promotion.label}</dt><dd>−{money(promotion.amount)}</dd></div>)}
      {quote.couponDiscount>0&&<div><dt>優惠折抵</dt><dd>−{money(quote.couponDiscount)}</dd></div>}
      <div><dt>運費</dt><dd>{shipping.amount===null?'待計算':shipping.amount===0?'免運':money(shipping.amount)}</dd></div>
      <div className="checkout-total"><dt>總金額</dt><dd>{total===null?'待計算':money(total)}</dd></div>
    </dl>
    {(!quote.canCheckout||cart.state.review)&&!feedback&&<p className="checkout-error" role="alert">購物車有商品或優惠需要確認，請返回購物車更新後再繼續。</p>}
    {feedback&&<div id="checkout-feedback" tabIndex={-1} className="checkout-feedback checkout-error-target">
      <p className="checkout-error" role="alert">{feedback.text}</p>
      {feedback.action==='cart'&&<a className="text-link" href="/cart">返回購物車核對商品</a>}
      {feedback.action==='rates'&&<button className="cart-outline" type="button" onClick={()=>{setFeedback(undefined);reloadRates(n=>n+1);}}>重新載入運費</button>}
      {feedback.action==='address'&&<><button className="cart-text-button" type="button" onClick={()=>setFocusTarget('county')}>檢查配送地區</button>
        <a className="text-link" href="/contact">聯絡客服</a></>}
      {feedback.action==='contact'&&<a className="text-link" href="/contact">聯絡客服</a>}
      {feedback.action==='login'&&<button className="cart-outline" type="button" onClick={()=>{
        void signInAgain().catch(()=>explain('暫時無法重新登入，請稍後重試。','login'));
      }}>重新登入</button>}
    </div>}
    <div className="checkout-actions">
      <a className="button checkout-secondary" href="/shop">繼續選購</a>
      <button className="button checkout-primary" disabled={busy} type="submit">{busy?'處理中…':'前往結帳'}</button>
    </div>
  </form>;
}
