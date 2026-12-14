export const colors=[{id:'black',name:'黑色',hex:'#292a28'},{id:'beige',name:'米色',hex:'#d7c6ac'},{id:'gray',name:'灰色',hex:'#999b98'},{id:'brown',name:'咖啡',hex:'#806452'},{id:'blue',name:'藍色',hex:'#687d92'},{id:'green',name:'綠色',hex:'#81907c'},{id:'pink',name:'粉色',hex:'#d6b7b6'}];
export const categories=[['all','全部商品'],['backpack','後背包'],['crossbody','側背包'],['tote','手提包'],['shoulder','肩背包'],['leather','真皮包款'],['wallet','皮夾'],['korea','韓國製'],['sale','SALE']];
export type ShopVariant = {id:string; name:string; code:string; hex:string; stock:number; price:number; image?:string; color?:string; style?:string};
export type ShopProduct = {
  id:string; code:string; slug:string; name:string; brand:string; categories:string[]; price:number;
  originalPrice?:number; image:string; imageAlt?:string; type:string; color:string; material:string;
  features:string[]; tags:string[]; badge:string; rank:number; sales:number; addedAt:string; stock:number;
  colors:ShopVariant[]; featured:boolean; isNew:boolean; bestselling:boolean; campaignIds:string[];
};
export const productHref = (p:Pick<ShopProduct,'slug'>) => `/products/${encodeURIComponent(p.slug)}`;
export const cartIdFor = (p:ShopProduct, variantId:string) => variantId==='default' ? p.id : `${p.id}--${variantId}`;

