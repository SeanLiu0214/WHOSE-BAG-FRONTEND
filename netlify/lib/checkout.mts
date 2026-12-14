import {createHash, randomUUID} from 'node:crypto';
import type postgres from 'postgres';
import {districts} from '../../src/cart/taiwan-postcodes.ts';
import {homeShipping, orderIdValid, payable, quoteVersion, validAmount, validateDraft,
  type AtmAccount, type Bank, type CheckoutDraft, type Invoice, type Order, type Rates, type Recipient} from '../../src/cart/checkout-model.ts';
import type {CartQuote, QuoteLine} from '../../src/products/public-model.ts';
import {cartQuote, catalogDatabase} from './public-products.mts';
import {parseQuoteItems, object, readJson, str} from './request-input.mts';

type Sql = ReturnType<typeof postgres>;
type Snapshot = Pick<Order,'quote'|'shipping'|'total'|'payment'|'test'> & {
  coupon:string; delivery:'home'; buyer:{name:string; email:string; phone:string|null};
  recipient:Recipient; invoice:Invoice; note:string;
};
type OrderRow = {id:string;order_number:string;snapshot:Snapshot;atm:AtmAccount|null;paid_at:Date|null};
type Member = {id:string; name:string; email:string; phone:string|null};
export type AtmGateway = {
  banks:Bank[];
  test:boolean;
  // The provider must reuse the order reference when retries follow an uncertain response.
  issue(order:{reference:string;amount:number;bank:Bank}):Promise<AtmAccount>;
};
type Quote = (items:QuoteLine[],coupon:string)=>Promise<CartQuote>;
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const json = (body:unknown,status=200) => Response.json(body,{status,headers});
const problem = (error:string,status:number) => json({error},status);

export function readShippingRates(value:string|undefined):Rates {
  if (!value) return {};
  const data:unknown=JSON.parse(value);
  const codes=new Set(Object.values(districts).flatMap(area=>Object.values(area)));
  if (!data || typeof data!=='object' || Array.isArray(data)) throw new Error('Invalid delivery rate settings');
  for (const [key,rate] of Object.entries(data)) {
    if ((!Object.hasOwn(districts,key) && !codes.has(key)) ||
        (rate!==null && (!Number.isSafeInteger(rate) || rate<0 || rate>10000))) {
      throw new Error('Invalid delivery rate settings');
    }
  }
  return data as Rates;
}

function present(row:OrderRow):Order & {coupon:string} {
  const {quote,shipping,total,payment,coupon,test}=row.snapshot;
  return {id:row.id,number:row.order_number,quote,shipping,total,payment,coupon,test,atm:row.atm,
    paidAt:row.paid_at?.toISOString()??null};
}

export async function handleCheckout(request:Request,sql:Sql,member:Member,env:NodeJS.ProcessEnv,local:boolean,
  {gateway, quote=(items,coupon)=>cartQuote(catalogDatabase(env,local),items,coupon)}:{gateway?:AtmGateway;quote?:Quote}={}) {
  const url=new URL(request.url);
  const action=url.searchParams.get('action');
  if (action==='checkout-shipping' && request.method==='GET') {
    return json({rates:readShippingRates(env.CHECKOUT_HOME_SHIPPING_RATES)});
  }
  if ((action==='checkout-recipient' || action==='checkout-settings') && request.method==='GET') {
    const [saved]=await sql<{recipient:Recipient}[]>`select recipient from whose_bag.member_shipping_addresses where member_id=${member.id}`;
    return json({saved:saved?.recipient??null,...(action==='checkout-settings'&&{rates:readShippingRates(env.CHECKOUT_HOME_SHIPPING_RATES)})});
  }
  if (action==='checkout-create' && request.method==='POST') {
    const body=object(await readJson(request));
    const attempt=str(body.attempt,36), expected=str(body.expected,41000);
    if (!orderIdValid(attempt)) return problem('invalid_checkout',400);
    const items=parseQuoteItems(body.items);
    const coupon=str(body.coupon,40);
    const raw=object(body.draft);
    const draft:CheckoutDraft={
      payment:raw.payment==='atm'?'atm':'', delivery:raw.delivery==='home'?'home':'',
      invoice:raw.invoice==='personal'||raw.invoice==='company'?raw.invoice:'',
      name:str(raw.name,50),phone:str(raw.phone,20),county:str(raw.county,20),district:str(raw.district,20),
      address:str(raw.address,200),taxId:str(raw.taxId??'',8),company:str(raw.company??'',100),note:str(raw.note,1000),
      save:raw.save===true,
    };
    const {errors,recipient,invoice,note}=validateDraft(draft);
    if (Object.keys(errors).length) return json({error:'fields',fields:errors},422);
    const cart=items.map(({id,variant,quantity})=>[id,variant,quantity]);
    const fingerprint=createHash('sha256').update(JSON.stringify([cart,expected,coupon,recipient,invoice,note,draft.save])).digest('hex');
    const [previous]=await sql<OrderRow[]>`select * from whose_bag.checkout_orders
      where member_id=${member.id} and attempt_id=${attempt}`;
    if (previous) return json({order:present(previous)});

    const current=await quote(items,coupon);
    const rates=readShippingRates(env.CHECKOUT_HOME_SHIPPING_RATES);
    const shipping=homeShipping(rates,recipient.county,recipient.district,current.freeShipping).amount;
    return await sql.begin(async tx=>{
      await tx`select pg_advisory_xact_lock(hashtextextended(${member.id}, 0))`;
      const [existing]=await tx<OrderRow[]>`select * from whose_bag.checkout_orders
        where member_id=${member.id} and attempt_id=${attempt}`;
      if (existing) return json({order:present(existing)});
      const [open]=await tx<OrderRow[]>`select * from whose_bag.checkout_orders where member_id=${member.id}
        and fingerprint=${fingerprint} and atm is null and paid_at is null and created_at>now()-interval '30 minutes'
        order by created_at desc limit 1`;
      if (open) return json({order:present(open)});

      if (shipping===null) return json({error:'shipping',rates,quote:current},409);
      if (!current.canCheckout) return json({error:current.promotionConflict?'quote_changed':'stock',rates,quote:current},409);
      if (expected!==quoteVersion(current,shipping)) return json({error:'quote_changed',rates,quote:current},409);
      const total=payable(current,shipping);
      if (!validAmount(total)) return problem('amount',422);
      const snapshot:Snapshot={quote:current,shipping,total,coupon,payment:'atm',delivery:'home',test:gateway?.test??false,
        buyer:{name:member.name,email:member.email,phone:member.phone},recipient,invoice,note};
      const number='WB'+randomUUID().replace(/-/g,'').slice(0,18).toUpperCase();
      const [created]=await tx<OrderRow[]>`insert into whose_bag.checkout_orders (order_number,member_id,attempt_id,fingerprint,snapshot)
        values (${number},${member.id},${attempt},${fingerprint},${JSON.stringify(snapshot)}::text::jsonb) returning *`;
      if (draft.save) await tx`insert into whose_bag.member_shipping_addresses (member_id,recipient)
        values (${member.id},${JSON.stringify(recipient)}::text::jsonb)
        on conflict (member_id) do update set recipient=excluded.recipient`;
      return json({order:present(created)},201);
    });
  }

  const id=url.searchParams.get('order');
  if (!orderIdValid(id)) return problem('order_missing',404);
  if (action==='checkout-order' && request.method==='GET') {
    const [row]=await sql<OrderRow[]>`select * from whose_bag.checkout_orders where id=${id} and member_id=${member.id}`;
    return row?json({order:present(row),banks:gateway?.test===row.snapshot.test?gateway.banks:[]}):problem('order_missing',404);
  }
  if (action==='checkout-atm' && request.method==='POST') {
    const code=str(object(await readJson(request)).bank,10);
    return await sql.begin(async tx=>{
      const [row]=await tx<OrderRow[]>`select * from whose_bag.checkout_orders where id=${id} and member_id=${member.id} for update`;
      if (!row) return problem('order_missing',404);
      if (row.atm) return json({order:present(row)});
      if (!gateway || gateway.test!==row.snapshot.test) return problem('atm_unavailable',503);
      const bank=gateway.banks.find(bank=>bank.code===code);
      if (!bank) return problem('bank_required',422);
      let atm:AtmAccount;
      try {
        atm=await gateway.issue({reference:row.order_number,amount:row.snapshot.total,bank});
        if (!atm.bank.name || !/^\d{3}$/.test(atm.bank.code) || !/^\d{8,30}$/.test(atm.account) || atm.amount!==row.snapshot.total ||
            !(Date.parse(atm.expiresAt)>Date.now())) throw new Error('Invalid ATM result');
      } catch {
        return problem('atm_failed',502);
      }
      const [updated]=await tx<OrderRow[]>`update whose_bag.checkout_orders set atm=${JSON.stringify(atm)}::text::jsonb
        where id=${id} and member_id=${member.id} returning *`;
      return json({order:present(updated)});
    });
  }
  return problem('method',405);
}
