import {useEffect, useRef, type RefObject} from 'react';
import {X} from 'lucide-react';
import {checkoutAuthHref,quickCheckoutPath} from '../member/login-service';
import './checkout.css';

export function CheckoutLoginDialog({onClose, returnToProduct, triggerRef, reviewPrices}:{
  onClose:()=>void;
  returnToProduct?:string;
  reviewPrices?:boolean;
  triggerRef?:RefObject<HTMLButtonElement|null>;
}) {
  const favorite=Boolean(returnToProduct);
  const authHref=(path:'/login'|'/register/terms')=>returnToProduct
    ? path+'?'+new URLSearchParams({next:returnToProduct})
    : checkoutAuthHref(path,false,reviewPrices?quickCheckoutPath:undefined);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const trigger = triggerRef?.current ?? document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('.checkout-login-primary')?.focus();
    document.body.classList.add('checkout-dialog-open');
    return () => {
      dialog.close();
      document.body.classList.remove('checkout-dialog-open');
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, [triggerRef]);
  return <dialog ref={ref} className="checkout-login" aria-labelledby="checkout-login-title"
    aria-describedby={favorite?"checkout-login-description":"checkout-login-description checkout-login-cart-note"}
    onCancel={event => {event.preventDefault();onClose();}}
    onClick={event => {if (event.target === event.currentTarget) onClose();}}>
    <div className="checkout-login-inner">
      <button className="icon-button checkout-login-close" type="button" aria-label="關閉登入提示" onClick={onClose}><X size={21}/></button>
      <p className="eyebrow">WHOSE BAG</p>
      <h2 id="checkout-login-title">請先登入會員</h2>
      <p id="checkout-login-description">{favorite?'登入會員後，即可將此商品加入收藏':'登入會員後，即可繼續完成您的購物流程。'}</p>
      <p>尚未成為會員？立即免費註冊，享受會員專屬優惠及便利的購物服務。</p>
      <div className="checkout-login-actions">
        <a className="button checkout-login-primary" href={authHref('/login')}>登入會員</a>
        <a className="button checkout-login-register" href={authHref('/register/terms')}>免費註冊</a>
      </div>
      <button className="cart-text-button" type="button" onClick={onClose}>{favorite||reviewPrices?'返回商品':'返回購物車'}</button>
      {!favorite&&<p id="checkout-login-cart-note">您購物車內的商品將會保留，登入後即可繼續結帳。</p>}
    </div>
  </dialog>;
}
