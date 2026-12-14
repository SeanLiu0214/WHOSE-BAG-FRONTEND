import {cartConfig,money} from '../cart/model';
import data from './faq-data.json';

export const faqCategories=data.categories;
export type FaqItem = {
  id:string; category:string; question:string;
  answer:{heading?:string; text:string; list?:string[]; tone?:string}[];
  sortOrder:number; isActive:boolean; createdAt:string; updatedAt:string;
};
export const faqItems:FaqItem[] = data.items.filter(item=>item.isActive).sort((a,b)=>a.sortOrder-b.sortOrder);
export const resolveFaqText = (text:string) => text.replaceAll('{{freeShippingThreshold}}', money(cartConfig.freeShippingThreshold));

