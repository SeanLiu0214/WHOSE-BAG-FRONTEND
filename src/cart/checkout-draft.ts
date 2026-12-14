import {emptyDraft,type CheckoutDraft,type Recipient} from './checkout-model';
import {postalCode} from './taiwan-postcodes';

const prefix='whosebag.checkout.';
const ownerKey='whosebag.checkout-owner';
export const recipientFields=['name','phone','county','district','address'] as const;
type RecipientField=typeof recipientFields[number];
export type DraftState={draft:CheckoutDraft;edited?:RecipientField[];attempt?:string;cartKey?:string;orderId?:string};

export function retainCheckoutOwner(memberId:string) {
  try {
    const previous=sessionStorage.getItem(ownerKey);
    if (previous && previous!==memberId) sessionStorage.removeItem(prefix+previous);
    for (let index=sessionStorage.length-1;index>=0;index--) {
      const key=sessionStorage.key(index);
      if (key?.startsWith(prefix) && key!==prefix+memberId && !key.startsWith(prefix+memberId+'.')) sessionStorage.removeItem(key);
    }
    sessionStorage.setItem(ownerKey,memberId);
  } catch {}
}

export function readCheckoutDraft(memberId:string,session:string,defaults:Pick<CheckoutDraft,'name'|'phone'>):DraftState {
  const draft={...emptyDraft,...defaults};
  try {
    const current=JSON.parse(sessionStorage.getItem(prefix+memberId)??'null');
    if (current?.draft) return {...current,draft:{...draft,...current.draft}};
    const legacy=JSON.parse(sessionStorage.getItem(prefix+memberId+'.'+session)??'null');
    if (legacy?.draft) return {draft:{...draft,...legacy.draft},edited:[...recipientFields]};
  } catch {}
  return {draft};
}

export function saveCheckoutDraft(memberId:string,session:string,state:DraftState) {
  try {
    sessionStorage.setItem(prefix+memberId,JSON.stringify(state));
    sessionStorage.removeItem(prefix+memberId+'.'+session);
  } catch {}
}

export function clearSubmittedDraft(memberId:string,orderId:string) {
  try {
    if (JSON.parse(sessionStorage.getItem(prefix+memberId)??'null')?.orderId===orderId) {
      sessionStorage.removeItem(prefix+memberId);
    }
  } catch {}
}

export function applySavedRecipient(state:DraftState,saved:Recipient):DraftState {
  if (state.orderId) return state;
  const draft={...state.draft};
  const edited=state.edited??[];
  const county=typeof saved.county==='string'?saved.county.replace(/^台/,'臺'):'';
  for (const field of ['name','phone','address'] as const) {
    if (!edited.includes(field) && typeof saved[field]==='string') draft[field]=saved[field];
  }
  if (!edited.includes('county') && county) draft.county=county;
  if (!edited.includes('district') && draft.county===county && postalCode(county,saved.district)) draft.district=saved.district;
  return recipientFields.every(field=>draft[field]===state.draft[field])?state:{...state,draft,attempt:undefined};
}
