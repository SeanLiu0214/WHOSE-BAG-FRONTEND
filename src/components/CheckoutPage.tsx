import {useCallback,useEffect,useState} from 'react';
import {flushSync} from 'react-dom';
import {useCart} from '../cart/CartContext';
import {CheckoutSteps} from './CheckoutSteps';
import {CheckoutDetails} from './CheckoutDetails';
import {CheckoutPayment} from './CheckoutPayment';
import {useMember, type Member} from '../member/MemberAuth';
import {checkoutAuthHref, clearMemberNext, memberUnavailable, memberReturnPath, quickCheckoutPath} from '../member/login-service';
import {orderIdValid} from '../cart/checkout-model';
import {retainCheckoutOwner} from '../cart/checkout-draft';
import './checkout.css';

function CheckoutSession({auth,step,order}:{auth:NonNullable<ReturnType<typeof useMember>>;step:2|3|4;order:string|null}) {
  const {verifyMember} = auth;
  const {state, summary, status, reload} = useCart();
  const [verified,setVerified] = useState<Member|null>(null);
  const [unavailable,setUnavailable] = useState(false);
  const [attempt,retry] = useState(0);
  const recheck = useCallback(() => retry(value => value + 1),[]);
  const next=memberReturnPath(location.pathname+location.search);
  const priceChanged=next===quickCheckoutPath&&summary.lines.some(line=>line.priceChanged);
  const canShow = verified && (step!==2 || status === 'ready' && state.items.length>0 && !priceChanged);

  useEffect(() => {
    let controller:AbortController;
    function check(blocking = true) {
      controller?.abort();
      controller = new AbortController();
      const {signal} = controller;
      setUnavailable(false);
      if (blocking) setVerified(null);
      void verifyMember(signal).then(member => {
        if (signal.aborted) return;
        if (!member) location.replace(checkoutAuthHref('/register/terms',false,next));
        else setVerified(member);
      }).catch((error:unknown) => {
        if (signal.aborted) return;
        setVerified(null);
        const code = error instanceof Error ? error.message : '';
        if (code === 'unauthorized') {
          void auth.logout(true,next).catch(() => {if (!signal.aborted) setUnavailable(true);});
        } else if (code === 'email_unverified') location.replace(checkoutAuthHref('/register/terms',false,next));
        else setUnavailable(true);
      });
    }
    const refresh = () => { if (!document.hidden) check(false); };
    const onRestore = (event:PageTransitionEvent) => { if (event.persisted) check(); };
    const onLeave = () => {controller.abort();flushSync(() => setVerified(null));};
    check();
    const timer = window.setInterval(() => { if (!document.hidden) check(false); }, 20000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('pageshow',onRestore);
    window.addEventListener('pagehide',onLeave);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus',refresh);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('pageshow',onRestore);
      window.removeEventListener('pagehide',onLeave);
    };
  }, [verifyMember, attempt,next]);

  useEffect(() => {
    if (!verified) return;
    retainCheckoutOwner(verified.id);
    clearMemberNext();
    if (step!==2 || status!=='ready') return;
    if (!state.items.length) location.replace('/cart?checkout=empty');
    else if (priceChanged) location.replace('/cart?checkout=price');
  }, [verified,step,status,state.items.length,priceChanged]);

  if (!canShow) return <>
    <p role="status">{unavailable ? memberUnavailable : status === 'error' && verified
      ? '目前無法載入購物車，請稍後再試。' : '確認會員與結帳資料中…'}</p>
    {unavailable && <button type="button" className="button" onClick={() => retry(value => value + 1)}>重新確認</button>}
    {status === 'error' && verified && <button type="button" className="button" onClick={reload}>重新載入購物車</button>}
  </>;

  return step===2
    ? <CheckoutDetails key={verified.id} member={verified} session={auth.sessionId!} getToken={auth.getToken}
        signInAgain={()=>auth.logout(true,next)}/>
    : <CheckoutPayment step={step} orderId={order!} memberId={verified.id} getToken={auth.getToken} recheck={recheck}/>;
}

const headings={2:'填寫資料',3:'付款',4:'完成訂購'};

export function CheckoutPage({step}:{step:2|3|4}) {
  const auth = useMember();
  const cart=useCart();
  const signedOut = !auth || auth.sessionReady && !auth.isSignedIn;
  const [seenSession,setSeenSession] = useState(Boolean(auth?.isSignedIn));
  const order=new URLSearchParams(location.search).get('order');
  const validRoute=step===2||orderIdValid(order);
  useEffect(() => {
    document.title = headings[step]+' | WHOSE BAG';
    if (!validRoute) location.replace('/checkout');
  }, [step,validRoute]);
  useEffect(() => {
    const robots=document.createElement('meta');
    robots.name='robots';
    robots.content='noindex, nofollow';
    document.head.append(robots);
    return ()=>robots.remove();
  },[]);
  useEffect(() => {
    if (!validRoute) return;
    if (auth?.isSignedIn) setSeenSession(true);
    if (!signedOut || auth?.signingOut) return;
    if (step===2 && !seenSession) {
      if (cart.storageStatus==='loading') return;
      if (cart.storageStatus==='ready' && !cart.state.items.length) {
        location.replace('/cart?checkout=empty');
        return;
      }
    }
    location.replace(checkoutAuthHref('/login',seenSession,memberReturnPath(location.pathname+location.search)));
  }, [auth?.isSignedIn,auth?.signingOut,seenSession,signedOut,validRoute,step,cart.storageStatus,cart.state.items.length]);
  return <section className="checkout-page container">
    <h1>{headings[step]}</h1>
    <CheckoutSteps current={step}/>
    {validRoute && (auth?.sessionReady && auth.isSignedIn && auth.sessionId
      ? <CheckoutSession key={auth.sessionId} auth={auth} step={step} order={order}/>
      : <p role="status">{signedOut ? '正在前往會員登入…' : auth.sessionUnavailable ? memberUnavailable : '確認會員狀態中…'}</p>)}
    {step===2 && <p className="checkout-back"><a className="text-link" href="/cart" onClick={clearMemberNext}>返回購物車</a></p>}
  </section>;
}
