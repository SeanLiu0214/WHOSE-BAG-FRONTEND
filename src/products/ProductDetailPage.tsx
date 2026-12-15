import {isPages,pageHref} from '../deployment';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Heart,LoaderCircle,Minus,Plus} from 'lucide-react';
import {useCart} from '../cart/CartContext';
import {useCartCheckout} from '../cart/useCartCheckout';
import {money,quotedVariantQuantity} from '../cart/model';
import {CheckoutLoginDialog} from '../components/CheckoutLoginDialog';
import {ProductCard} from '../components/Sections';
import {useFavorites} from '../member/Favorites';
import {memberUnavailable} from '../member/login-service';
import {useMember} from '../member/MemberAuth';
import {cartIdFor,productHref} from '../shop/catalog';
import type {ProductDetail} from './public-model';
import {ProductGallery,ProductInformation,VariantChoices,productCategories} from './ProductInformation';
import {useCatalog,useProductDetail} from './public-service';
import './product-detail.css';

function ProductPrice({price,original}:{price:number;original?:number|null}){
  return <p className="product-price" aria-live="polite">
    <strong>{money(price)}</strong>{original!=null&&original>price&&<del>{money(original)}</del>}
  </p>;
}

type Selection={id?:string;quantity:string};
type Receipt={id:string;count:number;owner:string|null};

function readSelection():Selection{
  const query=new URLSearchParams(location.search);
  const saved=history.state?.productSelection as Selection|undefined;
  const id=query.get('wb-color'),quantity=query.get('wb-quantity');
  if(id&&quantity&&/^[1-9]\d{0,2}$/.test(quantity))return {id,quantity};
  return saved??{quantity:'1'};
}

function FavoriteButton({product,variant,quantity}:{product:ProductDetail;variant?:string;quantity:number}){
  const auth=useMember();
  const favorites=useFavorites();
  const [prompt,setPrompt]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const saved=favorites.ids.includes(product.id);
  const loading=favorites.loading||Boolean(auth&&!auth.sessionUnavailable&&(!auth.sessionReady||auth.isSignedIn&&!auth.result));
  const label=saved?'取消收藏':'收藏商品';
  const next=productHref(product)+(variant?'?'+new URLSearchParams({'wb-color':variant,'wb-quantity':String(quantity)}):'');
  const profileError=auth?.sessionUnavailable||auth?.result?.error;
  function toggle(){
    if(loading)return;
    if(auth?.sessionUnavailable){location.reload();return;}
    if(profileError){auth?.reload();return;}
    if(!auth?.result?.member){setPrompt(true);return;}
    if(favorites.error&&!favorites.ready)favorites.reload();
    else favorites.toggle(product.id);
  }
  return <div className="product-favorite">
    <button type="button" ref={trigger} aria-label={label} aria-pressed={saved} aria-disabled={loading}
      title={label} onClick={toggle}>{loading?<LoaderCircle size={21} className="product-favorite-spinner" aria-hidden="true"/>:<Heart size={23} fill={saved?'currentColor':'none'} aria-hidden="true"/>}</button>
    {loading&&<span className="product-sr-only" role="status">處理收藏中…</span>}
    {favorites.error&&<p role="alert">目前無法更新收藏，請重試。</p>}
    {profileError&&<p role="alert">{memberUnavailable}</p>}
    {prompt&&<CheckoutLoginDialog onClose={()=>setPrompt(false)} returnToProduct={next} triggerRef={trigger}/>}
  </div>;
}

function ProductContent({product:p,items}:{product:ProductDetail;items:ReturnType<typeof useCatalog>['items']}){
  const cart=useCart();
  const checkout=useCartCheckout({reviewPrices:true});
  const [selection,setSelection]=useState(readSelection);
  const variant=p.colors.find(v=>v.id===selection.id)??p.colors.find(v=>v.stock>0)??p.colors[0];
  const price=variant?.price??p.price;
  const lineId=variant?cartIdFor(p,variant.id):'';
  const lineCount=cart.state.items.find(line=>line.id===lineId)?.quantity??0;
  const inCart=variant?Math.max(lineCount,quotedVariantQuantity(cart.summary.lines,p.slug,variant.id)):0;
  const stock=variant?.stock??0;
  const max=Math.max(0,Math.min(stock,999)-inCart);
  const requested=Number(selection.quantity);
  const quantity=Math.min(max,(!selection.id||selection.id===variant?.id)&&Number.isSafeInteger(requested)?Math.max(1,requested):1);
  const [receipt,setReceipt]=useState<Receipt|null>(()=>history.state?.productCheckout??null);
  const [queued,setQueued]=useState(false);
  const [adding,setAdding]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [addError,setAddError]=useState('');
  const addLock=useRef(false);
  const checkoutTrigger=useRef<HTMLButtonElement>(null);
  const [primary]=productCategories(p.categories);
  const related=items.filter(i=>i.id!==p.id&&i.categories.some(c=>p.categories.includes(c))).slice(0,4);
  const busy=adding||queued||checkout.checking;
  const canResume=Boolean(receipt&&receipt.id===lineId&&receipt.owner===cart.owner&&lineCount>=receipt.count);

  useEffect(()=>{
    const url=new URL(location.href);
    url.searchParams.delete('wb-color');
    url.searchParams.delete('wb-quantity');
    history.replaceState({...history.state,productSelection:selection,productCheckout:receipt},'',url);
  },[selection,receipt]);

  useEffect(()=>{
    if(!queued||cart.status==='loading'||checkout.checking)return;
    setQueued(false);
    if(cart.status==='ready'&&canResume)void checkout.proceed();
    else setAddError('目前無法確認購物車，請重新載入後再試。');
  },[queued,cart.status,checkout,canResume]);

  function choose(next:Selection){
    setSelection(next);
    setReceipt(null);
    setFeedback('');
    setAddError('');
    checkout.clearError();
  }

  function adjustQuantity(change:number){
    const next=Math.min(max,Math.max(1,quantity+change));
    if(!busy&&next!==quantity)choose({...selection,quantity:String(next)});
  }

  async function buy(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!variant||busy||addLock.current||cart.status!=='ready')return;
    const quick=(event.nativeEvent as SubmitEvent).submitter===checkoutTrigger.current;
    if(!quantity&&!(quick&&canResume))return;
    setFeedback('');
    setAddError('');
    checkout.clearError();
    if(quick&&canResume){await checkout.proceed();return;}
    addLock.current=true;
    setAdding(true);
    try{
      if(!await cart.add(lineId,quantity,price)){
        setAddError('無法加入購物車。請確認庫存、售價或購物車內的數量後再試。');
        return;
      }
      if(quick){setReceipt({id:lineId,count:lineCount+quantity,owner:cart.owner});setQueued(true);}
      else {setReceipt(null);setFeedback('已加入購物車');}
    }finally{
      addLock.current=false;
      setAdding(false);
    }
  }

  const optionImage=selection.id===variant?.id&&variant?.image
    ? {id:'variant-'+variant.id,url:variant.image,name:variant.name}
    : undefined;

  return <section className="product-detail section container">
    <Seo product={p}/>
    <nav className="cart-breadcrumb" aria-label="麵包屑"><a href={pageHref("/")}>首頁</a><span aria-hidden="true">/</span><a href={pageHref("/shop")}>逛逛商品</a>
      {primary&&<><span aria-hidden="true">/</span><a href={pageHref('/shop?category='+encodeURIComponent(primary[0]))}>{primary[1]}</a></>}
      <span aria-hidden="true">/</span><span aria-current="page">{p.name}</span>
    </nav>
    <div className="product-detail-layout">
      <ProductGallery key={selection.id??p.id} images={p.images??[]} variantImage={optionImage} fallback={p.image} name={p.name}/>
      <div className="product-detail-buy">
        <div className="product-heading"><h1>{p.name}</h1><FavoriteButton product={p} variant={variant?.id} quantity={quantity||1}/></div>
        {p.shortDescription&&<p className="product-intro">{p.shortDescription}</p>}
        <form onSubmit={buy}>
          <ProductPrice price={price} original={p.originalPrice}/>
          <VariantChoices variants={p.colors} label={p.variantName||'顏色'} selected={variant?.id} disabled={busy}
            onSelect={id=>{if(id!==selection.id)choose({id,quantity:variant?.id===id?selection.quantity:'1'});}}/>
          {variant?.style&&<p>{variant.style}</p>}
          <div className="product-quantity">
            <span id="product-quantity-label">數量</span>
            <div className="product-quantity-stepper" role="group" aria-labelledby="product-quantity-label">
              <button type="button" aria-label="減少數量" disabled={busy||quantity<=1} onClick={()=>adjustQuantity(-1)}>
                <Minus size={16} aria-hidden="true"/>
              </button>
              <output aria-label="目前數量">{quantity}</output>
              <button type="button" aria-label="增加數量" disabled={busy||quantity>=max} onClick={()=>adjustQuantity(1)}>
                <Plus size={16} aria-hidden="true"/>
              </button>
            </div>
            <span role="status">{stock===0?'暫時售完':max===0?'購物車已達此款式的可購買數量':inCart>0?'尚可加入 '+max+' 件':stock<=3?'僅剩 '+stock+' 件':''}</span>
          </div>
          <div className="product-purchase-actions">
            <button className="button product-add" type="submit" disabled={!quantity||busy||cart.status!=='ready'}>加入購物車</button>
            <button className="button" type="submit" ref={checkoutTrigger} disabled={(!quantity&&!canResume)||busy||cart.status!=='ready'}>{isPages ? '預覽結帳' : '立即結帳'}</button>
          </div>
          {feedback&&<p role="status">{feedback}</p>}
          {busy&&<p role="status">處理中…</p>}
          {(addError||checkout.error)&&<p role="alert">{addError||checkout.error} <a className="text-link" href={pageHref("/cart")}>查看購物車</a></p>}
          {cart.status==='error'&&<p role="alert">目前無法載入購物車。 <button type="button" className="cart-text-button" onClick={cart.reload}>重新載入</button></p>}
        </form>
        <ProductInformation product={p}/>
      </div>
    </div>
    {related.length>0&&<section className="product-related"><h2>相關商品</h2><div className="product-grid">
      {related.map(item=><ProductCard key={item.id} product={item}/>)}
    </div></section>}
    {checkout.prompt&&<CheckoutLoginDialog reviewPrices onClose={checkout.close} triggerRef={checkoutTrigger}/>}
  </section>;
}

function Seo({product:p}:{product:ProductDetail}){
  useEffect(()=>{
    const title=document.title;
    document.title=p.seoTitle||p.name+'｜WHOSE BAG';
    const initial=document.querySelector('meta[name="description"]');
    const old=initial?.getAttribute('content')??'';
    const description=p.metaDescription||p.shortDescription;
    if(description) initial?.setAttribute('content',description);
    const canonical=document.head.querySelector('link[rel="canonical"]') ? null : document.createElement('link');
    if(canonical){
      canonical.rel='canonical';
      canonical.href=p.canonicalUrl||location.origin+pageHref(productHref(p));
      document.head.append(canonical);
    }
    const elements=[['name','keywords',p.seoKeywords],['property','og:image',p.shareImage?.url??p.image]].flatMap(([attr,key,value])=>{
      if(!value)return [];
      const node=document.createElement('meta');node.setAttribute(attr!,key!);node.content=key==='og:image'?new URL(value,location.origin).href:value;document.head.append(node);return [node];
    });
    return()=>{document.title=title;initial?.setAttribute('content',old);canonical?.remove();elements.forEach(node=>node.remove());};
  },[p]);
  return null;
}


export function ProductDetailPage({slug}:{slug:string}){
  const result=useProductDetail(slug);
  const {items}=useCatalog();
  const p=result.product;
  useEffect(()=>{
    if(p&&location.pathname!==pageHref(productHref(p)))history.replaceState(history.state,'',pageHref(productHref(p))+location.search+location.hash);
  },[p]);
  if(result.error)return <section className="placeholder-page container"><p role="alert">目前無法載入商品。</p><button className="button" onClick={result.retry}>重新載入</button></section>;
  if(result.pending&&!p)return <p className="container" role="status">載入商品中…</p>;
  if(!p)return <section className="placeholder-page container"><h1>商品目前未販售</h1><a className="button" href={pageHref("/shop")}>返回商品列表</a></section>;
  return <ProductContent key={p.id} product={p} items={items}/>;
}
