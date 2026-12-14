import {completePath,orderHref,orderIdValid,paymentPath} from '../cart/checkout-model';

export function memberReturnPath(value: string | null) {
  if (!value?.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) return '/account';
  try {
    const target = new URL(value, location.origin);
    const path = target.pathname.replace(/\/+$/, '');
    if (target.origin !== location.origin) return '/account';
    if (path===paymentPath || path===completePath) {
      const id=target.searchParams.get('order');
      return orderIdValid(id)?orderHref(path,id):checkoutPath;
    }
    if (!/^\/(?:account(?:\/[a-z0-9-]+)*|cart|checkout|shop|products?\/[a-z0-9-]+)$/i.test(path)) return '/account';
    return path.toLowerCase() === '/checkout' ? (target.searchParams.get('review')==='prices'?quickCheckoutPath:checkoutPath) : target.pathname + target.search + target.hash;
  } catch {
    return '/account';
  }
}

export const checkoutPath = '/checkout';
export const quickCheckoutPath = '/checkout?review=prices';
export const isProductReturn = (next:string)=>/^\/products?\/[a-z0-9-]+(?:[?#]|$)/i.test(next);
export const isCheckoutReturn = (next:string)=>next===checkoutPath||next===quickCheckoutPath||
  next.startsWith(paymentPath+'?order=')||next.startsWith(completePath+'?order=');
export const emptyCartMessage = '您的購物車目前沒有商品，歡迎繼續選購。';
export const stockMessage = '部分商品庫存已變動，請確認購物車內容後再繼續結帳。';
export const promotionMessage = '部分商品優惠已變動，請確認最新結帳金額。';
export const expiredMessage = '您的登入狀態已逾時，請重新登入以繼續結帳。';
export const memberUnavailable = '目前暫時無法確認會員狀態，請稍後再試。';
const nextKey = 'whose-bag-auth-next';

export function saveMemberNext(next:string) {
  sessionStorage.setItem(nextKey, memberReturnPath(next));
}
export function takeMemberNext() {
  return memberReturnPath(sessionStorage.getItem(nextKey));
}
export function clearMemberNext() {
  sessionStorage.removeItem(nextKey);
}
export function checkoutAuthHref(path:'/login'|'/register/terms', expired = false, next=checkoutPath) {
  const query = new URLSearchParams({source:'checkout',next});
  if (expired) query.set('expired','1');
  return path + '?' + query;
}

