import type {CartQuote, QuotedLine} from '../products/public-model';
import {districts,postalCode} from './taiwan-postcodes.ts';

export const paymentPath = '/checkout/payment';
export const completePath = '/checkout/complete';
export const paymentLabel = 'ATM 轉帳（虛擬帳號）';

export type Recipient = {name:string; phone:string; county:string; district:string; postalCode:string; address:string};
export type Invoice = {type:'personal'} | {type:'company'; taxId:string; company:string};
export type CheckoutDraft = Omit<Recipient,'postalCode'> & {
  payment:''|'atm'; delivery:''|'home'; invoice:''|Invoice['type']; taxId:string; company:string; note:string; save:boolean;
};
export const emptyDraft:CheckoutDraft = {
  name:'',phone:'',county:'',district:'',address:'',payment:'',delivery:'',invoice:'',taxId:'',company:'',note:'',save:false,
};
export type Field = Exclude<keyof CheckoutDraft,'save'>;
export type ErrorField = Field|'postal';
export type Errors = Partial<Record<ErrorField,string>>;
export type Rates = Record<string,number|null>;
export type Bank = {code:string;name:string};
export type AtmAccount = {bank:Bank; account:string; amount:number; expiresAt:string};
export type Order = {
  id:string; number:string; quote:CartQuote; shipping:number; total:number; coupon:string; payment:'atm'; atm:AtmAccount|null;
  paidAt:string|null; test:boolean;
};

function validTaxId(value:string) {
  if (!/^\d{8}$/.test(value)) return false;
  const sum = [...value].reduce((total,digit,i) => {
    const product = Number(digit) * [1,2,1,2,1,2,4,1][i];
    return total + Math.floor(product / 10) + product % 10;
  },0);
  return sum % 5 === 0 || value[6] === '7' && (sum + 1) % 5 === 0;
}

export function validateDraft(draft:CheckoutDraft) {
  const errors:Errors = {};
  const text = (value:string,max:number) => value.length <= max && !/[\u0000-\u001f\u007f]/.test(value) && /[\p{L}\p{N}]/u.test(value);
  const name=draft.name.trim(), phone=draft.phone.trim(), address=draft.address.trim();
  const cityCode=postalCode(draft.county,draft.district);
  const company=draft.company.trim(), taxId=draft.taxId.trim(), note=draft.note.trim();
  if (draft.payment!=='atm') errors.payment='請選擇付款方式';
  if (draft.delivery!=='home') errors.delivery='請選擇配送方式';
  if (draft.delivery==='home') {
    if (!name) errors.name='請填寫收件人姓名';
    else if (!text(name,50)) errors.name='請輸入有效的收件人姓名';
    if (!phone) errors.phone='請填寫收件人手機';
    else if (!/^09\d{8}$/.test(phone)) errors.phone='請輸入有效的收件人手機號碼';
    if (!Object.hasOwn(districts,draft.county)) errors.county='請選擇收件縣市';
    else if (!Object.hasOwn(districts[draft.county],draft.district)) errors.district='請選擇收件鄉鎮市區';
    else if (!/^\d{3}$/.test(cityCode)) errors.postal='無法取得郵遞區號，請重新選擇鄉鎮市區或重試';
    if (!address) errors.address='請填寫收件地址';
    else if (!text(address,200)) errors.address='請輸入有效的收件地址，包含街道及門牌';
  }
  if (draft.invoice!=='personal' && draft.invoice!=='company') errors.invoice='請選擇發票類型';
  if (draft.invoice==='company') {
    if (!taxId) errors.taxId='請填寫統一編號';
    else if (!validTaxId(taxId)) errors.taxId='請輸入有效的 8 位數統一編號';
    if (!company) errors.company='請填寫公司抬頭';
    else if (!text(company,100)) errors.company='請輸入有效的公司抬頭';
  }
  if (note.length>1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note)) errors.note='備註請使用一般文字，最多 1,000 字。';
  const recipient:Recipient={name,phone,address,county:draft.county,district:draft.district,postalCode:cityCode};
  const invoice:Invoice = draft.invoice==='company'?{type:'company',taxId,company}:{type:'personal'};
  return {errors,recipient,invoice,note};
}

export function homeShipping(rates:Rates, county:string,district:string,free:boolean) {
  const postal=postalCode(county,district);
  if (!postal) return {amount:null, message:''};
  const rate=Object.hasOwn(rates,postal)?rates[postal]:Object.hasOwn(rates,county)?rates[county]:undefined;
  if (rate===null) return {amount:null,message:'目前無法配送至這個地區。'};
  if (rate===undefined) return {amount:null,message:'目前無法取得此區的宅配運費。'};
  return {amount:free?0:rate,message:''};
}

export const payable = (quote:CartQuote,shipping:number) => Math.round((quote.total+shipping)*100)/100;
export const validAmount = (amount:number) => Number.isSafeInteger(Math.round(amount*100)) && amount>0;
export const quoteVersion = (quote:CartQuote,shipping:number) => JSON.stringify([
  quote.lines.map(line=>[line.id,line.variant,line.quantity,line.price,line.originalPrice??null,line.stock,line.subtotal]),
  quote.subtotal,quote.promotions,quote.couponDiscount,quote.total,shipping,
]);
export const orderHref = (path:string,id:string) => path+'?order='+encodeURIComponent(id);
export const orderIdValid = (id:string|null):id is string => Boolean(id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id));
export const productSpecification = (line:QuotedLine) => [line.colorName,line.size].filter(Boolean).join('／') || '單一規格';
