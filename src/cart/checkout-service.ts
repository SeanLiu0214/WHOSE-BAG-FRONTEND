import type {Bank,Errors,Order,Rates,Recipient} from './checkout-model';
import type {CartQuote} from '../products/public-model';

export type CheckoutReply = {
  order?:Order; banks?:Bank[]; rates?:Rates; saved?:Recipient|null|[]; quote?:CartQuote; fields?:Errors; error?:string;
};
export async function checkoutRequest(getToken:()=>Promise<string|null>,action:string,options:{
  order?:string; body?:object; signal?:AbortSignal;
}={}):Promise<CheckoutReply> {
  const token=await getToken();
  if (!token) return {error:'unauthorized'};
  const query=new URLSearchParams({action:'checkout-'+action});
  if (options.order) query.set('order',options.order);
  const timeout=AbortSignal.timeout(20000);
  const response=await fetch('/.netlify/functions/member?'+query,{
    cache:'no-store',signal:options.signal?AbortSignal.any([timeout,options.signal]):timeout,
    headers:{Authorization:'Bearer '+token,...(options.body&&{'Content-Type':'application/json'})},
    ...(options.body&&{method:'POST',body:JSON.stringify(options.body)}),
  });
  if (response.status===401) return {error:'unauthorized'};
  if (response.status===204) return {};
  return await response.json();
}
