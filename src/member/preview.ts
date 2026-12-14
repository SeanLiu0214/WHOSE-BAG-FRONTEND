/// <reference types="vite/client" />


export const accountPath = '/account';
export const previewAvailable = import.meta.env.DEV && !import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const sessionKey = 'whosebag.member.preview';

export function hasPreviewSession() {
  return previewAvailable && sessionStorage.getItem(sessionKey) === 'active';
}

export function startPreview() {
  if (previewAvailable) sessionStorage.setItem(sessionKey, 'active');
}

export function endPreview() {
  for (const key of [sessionKey, ...['profile', 'addresses', 'favorites', 'settings'].map(key => `${sessionKey}.${key}`)]) {
    sessionStorage.removeItem(key);
  }
}

export function readPreview<T>(key: string, initial: T): T {
  if (!hasPreviewSession()) return initial;
  const saved = sessionStorage.getItem(`${sessionKey}.${key}`);
  return saved ? JSON.parse(saved) as T : initial;
}

export function writePreview<T>(key: string, value: T) {
  if (hasPreviewSession()) sessionStorage.setItem(`${sessionKey}.${key}`, JSON.stringify(value));
}

export const orderStatuses = {
  unpaid: '待付款', preparing: '待出貨', shipped: '待收貨／待取貨',
  completed: '已完成', cancelled: '已取消', returned: '退換貨',
} as const;
export type OrderStatus = keyof typeof orderStatuses;

type Order = {
  id: string;
  date: string;
  product: {id:string;name:string;image:string;code:string;colorName:string};
  quantity: number;
  unitPrice: number;
  shipping: number;
  payment: 'pending' | 'paid' | 'refunded';
  fulfillment: 'queued' | 'shipped' | 'delivered' | 'cancelled';
  afterSales: 'none' | 'return';
};

export const orders: Order[] = previewAvailable ? [
  {id:'WB-DEMO-003', date:'2026-12-02', product:{id:'lana',code:'WB008',colorName:'黑色',name:'LANA 輕量斜背小方包',image:'/assets/product-placeholder.svg'}, quantity:1, unitPrice:790, shipping:60, payment:'pending', fulfillment:'queued', afterSales:'none'},
  {id:'WB-DEMO-002', date:'2026-11-24', product:{id:'multi-pocket',code:'WBKK030',colorName:'黑色',name:'多口袋大容量後背包',image:'/assets/product-placeholder.svg'}, quantity:1, unitPrice:1280, shipping:0, payment:'paid', fulfillment:'shipped', afterSales:'none'},
  {id:'WB-DEMO-001', date:'2026-11-12', product:{id:'quilted',code:'WB038',colorName:'奶茶色',name:'羊皮菱格手機包',image:'/assets/product-placeholder.svg'}, quantity:1, unitPrice:1480, shipping:0, payment:'paid', fulfillment:'delivered', afterSales:'none'},
] : [];

export function orderStatus(order: Order): OrderStatus {
  if (order.afterSales === 'return') return 'returned';
  if (order.fulfillment === 'cancelled') return 'cancelled';
  if (order.fulfillment === 'delivered') return 'completed';
  if (order.fulfillment === 'shipped') return 'shipped';
  return order.payment === 'pending' ? 'unpaid' : 'preparing';
}
export const orderTotal = (order: Order) => order.unitPrice * order.quantity + order.shipping;


