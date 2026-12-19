import {pageHref} from '../deployment';
import {UserProfile} from '@clerk/react';
import {MemberCallback} from './MemberCallback';
import {privacyText,useMember,type Member} from './MemberAuth';
import {MemberTerms, termsAvailable} from './MemberTerms';
import {useEffect, useState, type FormEvent, type ReactNode} from 'react';
import {ArrowRight, ChevronRight, CircleDollarSign, Heart, Package, ShoppingBag, Truck, RotateCcw, Wallet, Ticket, Coins} from 'lucide-react';
import {useCart} from '../cart/CartContext';
import {money} from '../cart/model';
import {QuickAddModal, ShopProductCard} from '../shop/ShopProductCard';
import type {ShopProduct} from '../shop/catalog';
import {useCatalog} from '../products/public-service';
import {useFavorites} from './Favorites';
import '../shop/shop.css';
import {MemberLogin} from './MemberLogin';
import {RegistrationPage, isRegistrationPath} from './RegistrationPage';
import {isCheckoutReturn, clearMemberNext, memberReturnPath, memberUnavailable} from './login-service';
import {accountPath, endPreview, hasPreviewSession, orders as previewOrders, orderStatus, orderStatuses, orderTotal, previewAvailable, readPreview, startPreview, writePreview, type OrderStatus} from './preview';
import './member.css';

const groups = [
  {title:'會員中心', links:[['', '會員總覽']]},
  {title:'訂單管理', links:[['orders','訂單查詢'],['cart','未結帳商品'],['purchases','買過清單'],['/order-lookup','訪客訂單查詢']]},
  {title:'會員權益', links:[['membership','會員等級'],['points','會員點數'],['coupons','我的折價券'],['credits','我的購物金']]},
  {title:'商品收藏', links:[['favorites','我的收藏'],['history','瀏覽紀錄'],['restock-alerts','補貨通知'],['price-alerts','降價通知']]},
  {title:'帳戶管理', links:[['profile','會員資料'],['addresses','常用收件地址'],['security','帳號安全'],['settings','通知設定']]},
  {title:'其他服務', links:[['events','活動報名紀錄'],['requests','線上索取紀錄'],['/contact','聯絡我們']]},
];
const pending = new Set(['history','restock-alerts','price-alerts','events','requests','/order-lookup']);
const subtitles: Record<string,string> = {
  orders:'MY ORDERS', cart:'SHOPPING BAG', purchases:'PURCHASE HISTORY', membership:'MEMBERSHIP',
  points:'REWARD POINTS', coupons:'MY COUPONS', credits:'STORE CREDIT', favorites:'MY FAVORITES',
  profile:'MY PROFILE', addresses:'ADDRESS BOOK', settings:'NOTIFICATIONS',
};
const publicPages: Record<string,string> = {
  '/login':'會員登入', '/register':'會員註冊', '/forgot-password':'忘記密碼',
  '/reset-password':'重設密碼', '/resend-verification':'重發會員認證信',
  '/order-lookup':'訪客訂單查詢', '/terms':'服務條款', '/privacy':'隱私權政策',
};
const entryMessages: Record<string,string> = {
  '/order-lookup':'訪客訂單查詢服務尚未開放。如需查詢，請聯絡客服。',
  '/terms':'服務條款準備中。',
  '/privacy':'隱私權政策準備中。',
};
const benefits = [
  {key:'favorites', label:'我的收藏', icon:Heart},
  {key:'points', label:'會員點數', icon:Coins},
  {key:'coupons', label:'我的折價券', icon:Ticket},
  {key:'credits', label:'我的購物金', icon:Wallet},
];
const shortcuts = [
  {key:'unpaid', icon:CircleDollarSign}, {key:'preparing', icon:Package},
  {key:'shipped', icon:Truck}, {key:'completed', icon:ShoppingBag}, {key:'returned', icon:RotateCcw},
] as const;
const memberUrl = (key: string) => key.startsWith('/') ? key : key ? `${accountPath}/${key}` : accountPath;

type Profile = {name:string; email:string; phone:string};
type Address = {id:string; name:string; phone:string; address:string; primary:boolean};
const sampleProfile = {name:'預覽會員', email:'member@example.test', phone:''};
const sampleBenefits = {points:0, coupons:0, credits:0};

export function isMemberPath(path: string) {
  return path === accountPath || path.startsWith(`${accountPath}/`) ||
    path === '/auth/callback' || path === '/auth/continue' || path === '/member' || path.startsWith('/member/') || Object.hasOwn(publicPages, path) || isRegistrationPath(path);
}

function usePreviewValue<T>(key: string, initial: T) {
  const auth = useMember();
  const [value, setValue] = useState(() => auth ? initial : readPreview(key, initial));
  function update(next: T) {
    writePreview(key, next);
    setValue(next);
  }
  return [value, update] as const;
}

function Panel({title, action, children}: {title:string; action?:ReactNode; children:ReactNode}) {
  return <section className="member-panel">
    <div className="member-panel-heading"><h2>{title}</h2>{action}</div>
    {children}
  </section>;
}

function Empty({text, shop = false}: {text:string; shop?:boolean}) {
  return <div className="member-empty">
    <p>{text}</p>{shop && <a className="button" href={pageHref("/shop")}>開始購物 <ArrowRight size={16}/></a>}
  </div>;
}

function Sidebar({section}: {section:string}) {
  const auth = useMember();
  const [logoutError,setLogoutError] = useState(false);
  function signOut() {
    if (auth) void auth.logout().catch(() => setLogoutError(true));
    else logout();
  }
  return <aside className="member-sidebar">
    <div className="member-mobile-nav"><label htmlFor="member-section">會員功能</label>
      <select id="member-section" value={section} onChange={event => location.assign(memberUrl(event.target.value))}>
        {groups.map(group => <optgroup key={group.title} label={group.title}>
          {group.links.map(([key,label]) => <option key={key} value={key}>{label}{pending.has(key) ? '（尚未開放）' : ''}</option>)}
        </optgroup>)}
        {!groups.some(group => group.links.some(([key]) => key === section)) && <option value={section} hidden>會員功能</option>}
      </select>
      <button type="button" className="member-text-button" onClick={signOut}>登出會員</button>
    </div>
    <nav aria-label="會員功能" className="member-desktop-nav">
      {groups.map(group => <div className="member-nav-group" key={group.title}>
        <h2>{group.title}</h2>
        {group.links.map(([key,label]) => <a key={key} href={memberUrl(key)} aria-current={section === key ? 'page' : undefined}>
          <span>{label}</span>{pending.has(key) ? <small>尚未開放</small> : <ChevronRight size={14}/>}
        </a>)}
      </div>)}
      <button type="button" className="member-text-button" onClick={signOut}>登出會員</button>
    </nav>
    {logoutError && <p role="alert">登出失敗，請稍後再試。</p>}
  </aside>;
}

function logout() {
  endPreview();
  location.replace('/login');
}

function AccountEntry({path}: {path:string}) {
  const title = publicPages[path] ?? '會員登入';
  return <div className="member-entry">
    <Panel title={title}>
      {path === '/terms' && termsAvailable ? <MemberTerms/> : path === '/privacy' && privacyText ? <div className="member-terms-copy">{privacyText.split(/\r?\n/).filter(Boolean).map((line,index) => <p key={index}>{line}</p>)}</div> : <p>{entryMessages[path] ?? title + '尚未開放。'}</p>}
      <div className="member-entry-links">
        <a className="text-link" href={pageHref("/login")}>返回會員登入</a>
        <a className="text-link" href={pageHref("/contact")}>聯絡我們</a>
      </div>
    </Panel>
  </div>;
}

function ProductGrid({products, toggle, favorites}: {products:ShopProduct[]; toggle:(id:string)=>void; favorites:string[]}) {
  const [quick, setQuick] = useState<{product:ShopProduct; color:string} | null>(null);
  return <>
    <div className="member-products">
      {products.map(product => <ShopProductCard key={product.id} product={product}
        onQuickAdd={(product,color) => setQuick({product,color})}
        favorite={favorites.includes(product.id)} onFavorite={() => toggle(product.id)}/>)}
    </div>
    {quick && products.some(p=>p.id===quick.product.id) && <QuickAddModal product={products.find(p=>p.id===quick.product.id)!} initialColor={quick.color} onClose={() => setQuick(null)}
      onAdded={name => window.dispatchEvent(new CustomEvent('notice',{detail:`已將 ${name} 加入購物車。`}))}/>}
  </>;
}

function OrderCard({order}: {order:typeof previewOrders[number]}) {
  return <article className="member-order">
    <div className="member-order-top"><strong>{order.id}</strong><time dateTime={order.date}>{order.date}</time><span>{orderStatuses[orderStatus(order)]}</span></div>
    <div className="member-order-body">
      <img src={order.product.image} alt="" width="64" height="64"/>
      <div><strong>{order.product.name}</strong><p>{order.product.code}・{order.product.colorName}・{order.quantity} 件</p></div>
      <strong>{money(orderTotal(order))}</strong>
      <a className="text-link" href={memberUrl(`orders/${order.id}`)}>查看訂單 <ChevronRight size={14}/></a>
    </div>
  </article>;
}

function OrderList({orders}: {orders:typeof previewOrders}) {
  const status = new URLSearchParams(location.search).get('status');
  const [search,setSearch] = useState('');
  const [months,setMonths] = useState(0);
  const threshold = new Date();
  threshold.setMonth(threshold.getMonth() - months);
  const filtered = orders.filter(order =>
    (status && Object.hasOwn(orderStatuses,status) ? orderStatus(order) === status : true) &&
    (!months || new Date(`${order.date}T00:00:00`) >= threshold) &&
    `${order.id} ${order.product.name}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return <Panel title="訂單查詢">
    <div className="member-order-filters" aria-label="訂單狀態">
      {([['','全部訂單'],...Object.entries(orderStatuses)]).map(([key,label]) =>
        <a key={key} href={memberUrl('orders') + (key ? `?status=${key}` : '')}
          aria-current={(status ?? '') === key ? 'page' : undefined}>{label}</a>)}
    </div>
    <div className="member-fields member-filter-fields">
      <label>搜尋訂單<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="輸入訂單編號或商品名稱"/></label>
      <label>訂單期間<select value={months} onChange={event => setMonths(Number(event.target.value))}>
        <option value={0}>全部期間</option><option value={3}>最近三個月</option>
        <option value={6}>最近六個月</option><option value={12}>最近一年</option>
      </select></label>
    </div>
    {filtered.length ? filtered.map(order => <OrderCard key={order.id} order={order}/>) : <Empty text="沒有符合條件的訂單。"/>}
  </Panel>;
}

function OrderDetail({id,orders}: {id:string; orders:typeof previewOrders}) {
  const order = orders.find(item => item.id === id);
  if (!order) return <Panel title="找不到訂單"><a className="text-link" href={memberUrl('orders')}>返回訂單查詢</a></Panel>;
  const progress = {unpaid:0, preparing:2, shipped:3, completed:4, cancelled:0, returned:4}[orderStatus(order)];
  return <Panel title={order.id} action={<a className="text-link" href={memberUrl('orders')}>返回訂單查詢</a>}>
    <ol className="member-progress">
      {['訂單成立','付款完成','商品準備','商品出貨','訂單完成'].map((step,index) =>
        <li key={step} className={index <= progress ? 'reached' : undefined} aria-current={index === progress ? 'step' : undefined}>{step}</li>)}
    </ol>
    <dl className="member-details">
      <div><dt>訂單日期</dt><dd>{order.date}</dd></div>
      <div><dt>付款方式</dt><dd>信用卡</dd></div>
      <div><dt>付款狀態</dt><dd>{{pending:'待付款',paid:'已付款',refunded:'已退款'}[order.payment]}</dd></div>
      <div><dt>配送方式</dt><dd>宅配</dd></div>
    </dl>
    <div className="member-order-body">
      <img src={order.product.image} alt="" width="64" height="64"/>
      <div><strong>{order.product.name}</strong><p>{order.product.code}・{order.product.colorName}・{order.quantity} 件</p></div>
      <strong>{money(order.unitPrice * order.quantity)}</strong>
    </div>
    <dl className="member-details"><div><dt>運費</dt><dd>{money(order.shipping)}</dd></div><div><dt>訂單總金額</dt><dd>{money(orderTotal(order))}</dd></div></dl>
    <a className="text-link" href={pageHref("/contact")}>聯絡客服</a>
  </Panel>;
}

function CartPreview() {
  const {status, summary, reload} = useCart();
  return <Panel title="未結帳商品" action={<a className="text-link" href={pageHref("/cart")}>前往購物車 <ChevronRight size={14}/></a>}>
    {status === 'loading' ? <p role="status">載入購物車中…</p> : status === 'error' ?
      <><p role="alert">目前暫時無法取得資料，請稍後再試。</p><button className="button" onClick={reload}>重新嘗試</button></> :
      summary.lines.length ? summary.lines.map(line => <div className="member-order-body" key={line.id}>
        <img src={line.image} alt="" width="64" height="64"/>
        <div><strong>{line.name}</strong><p>{line.colorName}・{line.quantity} 件</p></div>
        <strong>{money(line.price)}</strong>
      </div>) : <Empty text="購物車目前沒有商品。" shop/>}
  </Panel>;
}

function ProfileForm({profile, save}: {profile:Profile; save:(profile:Profile)=>void}) {
  const [message,setMessage] = useState('');
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name')).trim();
    if (!name) {setMessage('請輸入姓名。'); return;}
    save({...profile,name,phone:String(data.get('phone')).trim()});
    setMessage('已儲存本機預覽資料。');
  }
  return <Panel title="會員資料"><form className="member-fields" onSubmit={submit}>
    <label>姓名<input required name="name" defaultValue={profile.name} maxLength={50}/></label>
    <label>電子郵件<input value={profile.email} readOnly type="email"/></label>
    <label>手機號碼<input name="phone" type="tel" pattern="09[0-9]{8}" title="請輸入 09 開頭的 10 位數手機號碼" defaultValue={profile.phone}/></label>
    <button className="button">儲存資料</button><p role="status">{message}</p>
  </form></Panel>;
}

function Addresses() {
  const [addresses,save] = usePreviewValue<Address[]>('addresses',[]);
  const [editing,setEditing] = useState<Address | null>(null);
  const [message,setMessage] = useState('');
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name')).trim(), address = String(data.get('address')).trim();
    if (!name || !address) {setMessage('請填寫收件人及完整地址。'); return;}
    const entry = {...editing,id:editing.id || crypto.randomUUID(),name,address,phone:String(data.get('phone')),primary:data.has('primary') || addresses.length === 0};
    const next = editing.id ? addresses.map(item => item.id === entry.id ? entry : item) : [...addresses,entry];
    save(entry.primary ? next.map(item => ({...item,primary:item.id === entry.id})) : ensurePrimary(next));
    setEditing(null);
    setMessage('已儲存本機預覽地址。');
  }
  function ensurePrimary(items:Address[]) {
    return items.some(item => item.primary) ? items : items.map((item,index) => ({...item,primary:index === 0}));
  }
  return <Panel title="常用收件地址" action={<button type="button" className="member-text-button" onClick={() => setEditing({id:'',name:'',phone:'',address:'',primary:!addresses.length})}>新增地址</button>}>
    {addresses.map(item => <article className="member-order member-address" key={item.id}>
      <strong>{item.name} {item.primary && <small>預設地址</small>}</strong><p>{item.phone}・{item.address}</p>
      <button type="button" className="member-text-button" onClick={() => setEditing(item)}>編輯</button>
      <button type="button" className="member-text-button" onClick={() => {
        if (window.confirm('確定刪除此地址？')) {
          save(ensurePrimary(addresses.filter(address => address.id !== item.id)));
          if (editing?.id === item.id) setEditing(null);
          setMessage('已刪除地址。');
        }
      }}>刪除</button>
    </article>)}
    {!addresses.length && !editing && <Empty text="您目前尚未新增收件地址。"/>}
    {editing && <form key={editing.id || 'new'} className="member-fields" onSubmit={submit}>
      <label>收件人<input name="name" required maxLength={50} defaultValue={editing.name}/></label>
      <label>手機號碼<input name="phone" type="tel" required pattern="09[0-9]{8}" title="請輸入 09 開頭的 10 位數手機號碼" defaultValue={editing.phone}/></label>
      <label>完整地址<input name="address" required maxLength={180} defaultValue={editing.address}/></label>
      <label className="member-check"><input name="primary" type="checkbox" defaultChecked={editing.primary}/>設為預設地址</label>
      <div className="member-actions"><button className="button">儲存地址</button><button type="button" className="member-text-button" onClick={() => setEditing(null)}>取消</button></div>
    </form>}
    <p role="status">{message}</p>
  </Panel>;
}

function Settings() {
  const [settings,save] = usePreviewValue('settings',{news:false, alerts:false});
  const [saved,setSaved] = useState(false);
  return <Panel title="通知設定"><form className="member-fields" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save({news:data.has('news'),alerts:data.has('alerts')});
    setSaved(true);
  }}>
    <label className="member-check"><input type="checkbox" name="news" defaultChecked={settings.news} onChange={() => setSaved(false)}/>最新消息及優惠資訊</label>
    <label className="member-check"><input type="checkbox" name="alerts" defaultChecked={settings.alerts} onChange={() => setSaved(false)}/>商品追蹤通知</label>
    <button className="button">儲存設定</button>{saved && <p role="status">已儲存本機預覽設定。</p>}
  </form></Panel>;
}

function Overview({profile, favorites, live}: {profile:Profile; favorites:string[]; live:boolean}) {
  const orders = live ? [] : previewOrders;
  const counts = [favorites.length,sampleBenefits.points,sampleBenefits.coupons,money(sampleBenefits.credits)];
  return <>
    <section className="member-welcome">
      <div><span className="member-tier">一般會員{!live && ' · 預覽'}</span><h2>您好，{profile.name}</h2>
        <p>歡迎回到 WHOSE BAG，探索屬於您的日常風格。</p></div>
      <a className="button" href={memberUrl('profile')}>編輯會員資料 <ArrowRight size={16}/></a>
    </section>
    <div className="member-benefits">
      {benefits.map(({key,label,icon:Icon},index) => <a key={key} href={memberUrl(key)}>
        <Icon size={20}/><span>{label}</span><strong>{counts[index]}</strong>
      </a>)}
    </div>
    <Panel title="我的訂單" action={<a className="text-link" href={memberUrl('orders')}>查看全部訂單 <ChevronRight size={14}/></a>}>
      <div className="member-shortcuts">
        {shortcuts.map(({key,icon:Icon}) => <a key={key} href={memberUrl(`orders?status=${key}`)}>
          <Icon size={23}/><span>{orderStatuses[key]}</span><strong>{orders.filter(order => orderStatus(order) === key).length}</strong>
        </a>)}
      </div>
    </Panel>
    <Panel title="最近訂單">{orders.length ? orders.slice(0,3).map(order => <OrderCard key={order.id} order={order}/>) : <Empty text="您目前尚無訂單紀錄。" shop/>}</Panel>
    <Panel title="常用購物功能"><div className="member-common">
      {groups.flatMap(group => group.links).filter(([key]) => ['cart','purchases','favorites','history','restock-alerts','price-alerts','addresses','/order-lookup'].includes(key))
        .map(([key,label]) => <a key={key} href={memberUrl(key)}>{label}{pending.has(key) && <small>尚未開放</small>}<ChevronRight size={14}/></a>)}
    </div></Panel>
  </>;
}

function MemberContent({section, detail, member}: {section:string; detail:string; member?:Member}) {
  const orders = member ? [] : previewOrders;
  const [previewProfile,saveProfile] = usePreviewValue('profile',sampleProfile);
  const profile = member ? {...member,phone:member.phone || ''} : previewProfile;
  const {items:shopProducts,status:catalogStatus}=useCatalog();
  const {ids:favorites,toggle,error:favoritesError,reload:reloadFavorites}=useFavorites();
  const grid = (products:ShopProduct[]) => <ProductGrid products={products} favorites={favorites} toggle={toggle}/>;
  const name = groups.flatMap(group => group.links).find(([key]) => key === section)?.[1];
  let content:ReactNode;
  switch (section) {
    case '': content = <Overview profile={profile} favorites={favorites} live={!!member}/>; break;
    case 'orders': content = detail ? <OrderDetail id={detail} orders={orders}/> : <OrderList orders={orders}/>; break;
    case 'cart': content = <CartPreview/>; break;
    case 'purchases': content = <Panel title="買過清單">{grid(shopProducts.filter(product => orders.some(order => orderStatus(order) === 'completed' && order.product.id === product.id)))}</Panel>; break;
    case 'favorites': content = <Panel title="我的收藏">{favoritesError&&<p role="alert">暫時無法更新收藏。 <button onClick={reloadFavorites}>重試</button></p>}{favorites.length ? <>{grid(shopProducts.filter(product => favorites.includes(product.id)))}{catalogStatus==='ready'&&favorites.filter(id=>!shopProducts.some(product=>product.id===id)).map(id=><p key={id}>此收藏商品目前已下架。 <button onClick={()=>toggle(id)}>移除收藏</button></p>)}</> : <Empty text="您目前尚未收藏任何商品。" shop/>}</Panel>; break;
    case 'profile': content = member ? <LiveProfile member={member}/> : <ProfileForm profile={profile} save={saveProfile}/>; break;
    case 'addresses': content = member ? <Panel title="常用收件地址"><Empty text="收件地址服務尚未開放。"/></Panel> : <Addresses/>; break;
    case 'settings': content = member ? <LiveProfile member={member} settings/> : <Settings/>; break;
    case 'security': content = <Panel title="帳號安全">{member ? <UserProfile routing="hash" appearance={{elements:{rootBox:{maxWidth:"100%"},cardBox:{width:"100%",maxWidth:"100%"}}}}/> : <Empty text="請登入正式會員帳號後管理帳號安全。"/>}</Panel>; break;
    case 'membership': content = <Panel title="會員等級"><p>一般會員{!member && '（預覽）'}</p><p className="muted">正式會員等級及權益尚未公布。</p></Panel>; break;
    case 'points': content = <Panel title="會員點數"><p>可使用點數 {sampleBenefits.points} 點</p><Empty text="目前沒有點數交易紀錄。"/></Panel>; break;
    case 'coupons': content = <Panel title="我的折價券"><Empty text="您目前沒有可使用的折價券。"/></Panel>; break;
    case 'credits': content = <Panel title="我的購物金"><p>可使用購物金 {money(sampleBenefits.credits)}</p><Empty text="目前沒有購物金交易紀錄。"/></Panel>; break;
    default: content = <Panel title={name ?? '找不到會員頁面'}><Empty text={name ? '此功能尚未開放。' : '請透過會員功能選單前往需要的頁面。'}/></Panel>;
  }
  return <>
    <div className="member-layout"><Sidebar section={section}/><div className="member-content">
      {subtitles[section] && <p className="eyebrow member-section-label">{subtitles[section]}</p>}{content}
    </div></div>
    {!section && <section className="member-recommendations">
      <p className="eyebrow">RECOMMENDED FOR YOU</p><h2>為您推薦</h2>
      {grid([...shopProducts].filter(product => product.stock > 0).sort((a,b) => b.sales - a.sales).slice(0,4))}
    </section>}
  </>;
}

export function MemberPage({path}: {path:string}) {
  const registrationAlias = path === '/member/register' || path.startsWith('/member/register/');
  const canonical = registrationAlias ? path.slice('/member'.length) : path === '/member' || path.startsWith('/member/') ? accountPath + path.slice('/member'.length) : path;
  const isRegistration = isRegistrationPath(canonical);
  const isPrivate = canonical === accountPath || canonical.startsWith(`${accountPath}/`);
  const auth = useMember();
  const member = auth?.result?.member;
  const active = auth ? Boolean(member) : hasPreviewSession();
  const checking = Boolean(auth && (!auth.ready || (auth.isSignedIn && !auth.result)));
  const authError = auth?.result?.error;
  const needsRegistration = auth?.isSignedIn && !member && (!authError || authError === 'email_unverified');
  const next = memberReturnPath(new URLSearchParams(location.search).get('next'));
  const callback = canonical === '/auth/callback' || canonical === '/auth/continue';
  const screen = isPrivate && !active ? '/login' : canonical;
  const showLogin = screen === '/login' && !active;
  const showMember = active && isPrivate;
  const segments = canonical.slice(accountPath.length + 1).split('/');
  const section = showMember ? segments[0] : '';
  const detail = section === 'orders' && segments.length === 2 ? segments[1] : '';
  const name = showMember ? groups.flatMap(group => group.links).find(([key]) => key === section)?.[1] : publicPages[screen];

  useEffect(() => {
    document.title = showLogin ? '會員中心 | WHOSE BAG' : `${name || '會員中心'}｜WHOSE BAG`;
    if (registrationAlias) {
      location.replace(canonical + location.search);
    } else if (checking || callback || auth?.signingOut || authError && !needsRegistration) {
      return;
    } else if (!auth && active && isRegistration) {
      location.replace(accountPath);
    } else if (needsRegistration && (isPrivate || canonical === '/login')) {
      const target = isPrivate ? memberReturnPath(canonical + location.search + location.hash) : next;
      location.replace('/register/terms?next=' + encodeURIComponent(target));
    } else if (isPrivate && !active) {
      const query = new URLSearchParams({next:canonical + location.search + location.hash});
      location.replace(`/login?${query}`);
    } else if (canonical !== path) {
      location.replace(canonical + location.search);
    } else if (active && path === '/login') {
      location.replace(memberReturnPath(new URLSearchParams(location.search).get('next')));
    }
  }, [active,auth,authError,callback,canonical,checking,isPrivate,isRegistration,name,needsRegistration,next,path,registrationAlias,showLogin]);

  if (callback) return <MemberCallback callback={canonical === '/auth/callback'}/>;
  if ((isPrivate || canonical === '/login') && (checking || authError && !needsRegistration)) return <div className="member-page container">
    <p role="status">{auth?.sessionUnavailable ? memberUnavailable : checking ? '正在確認登入狀態…' :
      authError === 'forbidden' ? '此帳號無法使用會員服務。' : isCheckoutReturn(next) ? memberUnavailable : '目前無法取得會員資料。'}</p>
    {!checking && <><button className="button" onClick={auth?.reload}>重新確認</button><button className="member-text-button" onClick={() => void auth?.logout()}>登出會員</button></>}
    {isCheckoutReturn(next) && <a className="text-link" href={pageHref("/cart")} onClick={clearMemberNext}>返回購物車</a>}
  </div>;
  if (showLogin && isPrivate) return null;
  if (isRegistration) return !auth && active || registrationAlias ? null : <RegistrationPage path={canonical}/>;

  return <div className={`member-page container${showLogin ? ' member-login-page' : ''}`}>
    <nav className="member-crumb" aria-label="麵包屑">
      <a href={pageHref("/")}>首頁</a><ChevronRight size={13} aria-hidden="true"/>
      {showLogin ? <span aria-current="page">會員中心</span> : <a href={pageHref(accountPath)}>會員中心</a>}
      {!showLogin && name && name !== '會員總覽' && <><ChevronRight size={13}/><span aria-current="page">{name}</span></>}
    </nav>
    <header className="member-heading">
      <p className="eyebrow">{showLogin ? 'MEMBER CENTER' : 'MY ACCOUNT'}</p><h1>{screen === '/terms' ? '服務條款' : screen === '/privacy' ? '隱私權政策' : '會員中心'}</h1>
      {showLogin && <p className="member-login-welcome">歡迎回到 WHOSE BAG</p>}
    </header>
    {showMember ? <>
      {!member && <p className="member-preview-note">本機預覽・會員及訂單為測試資料，購物車沿用目前瀏覽器的官網購物車。</p>}
      <MemberContent section={section} detail={detail} member={member ?? undefined}/>
    </> : showLogin ? <>
      <MemberLogin next={next}/>
      {!auth && !isCheckoutReturn(next) && previewAvailable && <details className="member-local-preview">
        <summary>會員中心本機預覽</summary>
        <p>以測試資料檢視會員中心與訂單。</p>
        <button className="button" type="button" onClick={() => {startPreview(); location.replace(next);}}>進入本機預覽 <ArrowRight size={16}/></button>
      </details>}
    </> : ['/forgot-password','/reset-password','/resend-verification'].includes(screen) ? <MemberLogin next={next} path={screen}/> : <AccountEntry path={screen}/>}
  </div>;
}



function LiveProfile({member,settings=false}: {member:Member; settings?:boolean}) {
  const auth = useMember();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth || busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      await auth.update({name:settings ? member.name : data.get('name'),phone:settings ? member.phone : data.get('phone'),
        birthday:settings ? member.birthday : data.get('birthday'),gender:settings ? member.gender : data.get('gender'),
        marketing:settings ? data.has('news') : member.marketing_opt_in});
      setMessage('資料已儲存。');
    } catch { setMessage('無法儲存資料，請確認欄位後再試。'); }
    finally { setBusy(false); }
  }
  return <Panel title={settings ? '通知設定' : '會員資料'}>
    <form className="member-fields" onSubmit={submit}>
      {settings ? <label className="member-check"><input name="news" type="checkbox" defaultChecked={member.marketing_opt_in}/>最新消息及優惠資訊</label> : <>
        <label>會員編號<input value={member.id} readOnly/></label>
        <label>姓名<input name="name" maxLength={50} defaultValue={member.name} required/></label>
        <label>電子郵件<input value={member.email} type="email" readOnly/></label>
        <label>手機號碼<input name="phone" type="tel" pattern="09[0-9]{8}" defaultValue={member.phone ?? ''}/></label>
        <label>生日<input name="birthday" type="date" defaultValue={member.birthday?.slice(0,10) ?? ''}/></label>
        <label>性別<select name="gender" defaultValue={member.gender ?? ''}><option value="">未設定</option><option value="female">女性</option><option value="male">男性</option><option value="other">其他</option><option value="undisclosed">不透露</option></select></label>
      </>}
      <button className="button" disabled={busy}>{settings ? '儲存設定' : '儲存資料'}</button>
      {message && <p role="status">{message}</p>}
    </form>
  </Panel>;
}


