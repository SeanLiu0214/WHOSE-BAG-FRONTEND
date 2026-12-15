import {useEffect,useRef,useState} from 'react';
import {isPages,pageHref} from '../deployment';
import {useCart} from './CartContext';
import {useMember} from '../member/MemberAuth';
import {checkoutAuthHref,checkoutPath,memberUnavailable,promotionMessage,quickCheckoutPath,stockMessage} from '../member/login-service';

export function useCartCheckout({reviewPrices=false}:{reviewPrices?:boolean}={}){
  const cart=useCart();
  const auth=useMember();
  const next=reviewPrices?quickCheckoutPath:checkoutPath;
  const [prompt,setPrompt]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const locked=useRef(false);
  const checking=busy||Boolean(auth&&!auth.sessionReady&&!auth.sessionUnavailable);

  useEffect(()=>{setPrompt(false);},[auth?.sessionId,cart.owner]);

  async function proceed(){
    if(checking||locked.current||cart.status!=='ready')return;
    if(isPages){location.assign(pageHref('/checkout'));return;}
    setError('');
    if(auth?.sessionUnavailable){setError(memberUnavailable);return;}
    if(cart.state.review?.promotion||cart.summary.promotionConflict){setError(promotionMessage);return;}
    if(cart.state.review||!cart.summary.canCheckout){setError(stockMessage);return;}
    locked.current=true;
    setBusy(true);
    try{
      const quote=await cart.verify();
      if(quote?.promotionConflict){setError(promotionMessage);return;}
      if(!quote?.canCheckout){setError(stockMessage);return;}
      if(reviewPrices&&quote.lines.some(line=>line.priceChanged)){
        setError('商品價格已更新，請確認購物車內容後再繼續結帳。');
        return;
      }
      if(!auth?.isSignedIn){setPrompt(true);return;}
      const member=await auth.verifyMember();
      location.assign(member?next:checkoutAuthHref('/register/terms',false,next));
    }catch(error){
      const code=error instanceof Error?error.message:'';
      if(auth&&code==='unauthorized'){
        try{await auth.logout(true,next);}
        catch{setError(memberUnavailable);}
      }else if(code==='email_unverified')location.assign(checkoutAuthHref('/register/terms',false,next));
      else setError(memberUnavailable);
    }finally{
      locked.current=false;
      setBusy(false);
    }
  }
  return {proceed,checking,prompt,close:()=>setPrompt(false),error,clearError:()=>setError(''),sessionUnavailable:auth?.sessionUnavailable};
}
