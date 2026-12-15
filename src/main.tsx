import {ProductDetailPage} from './products/ProductDetailPage';
import {FaqPage} from './faq/FaqPage';
import {ShopPage} from './shop/ShopPage';
import {ContactPage} from './contact/ContactPage';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Header,Notice} from './components/Navigation';
import {HeroBanner} from './components/HeroBanner';
import {CampaignSection,BestSellerSection,AboutSection,NewsSection,SocialSection,ServiceFeatures,Footer,LineFloatingButton} from './components/Sections';
import {PlaceholderPage} from './components/PlaceholderPage';
import './styles.css';
import {CartProvider} from './cart/CartContext';
import {CartPage} from './components/CartPage';
import {CheckoutPage} from './components/CheckoutPage';
import {FavoritesProvider} from './member/Favorites';
import {MemberProvider} from './member/MemberAuth';
import {MemberPage, isMemberPath} from './member/MemberPage';
import {completePath,paymentPath} from './cart/checkout-model';
import {isPages,pageHref,storefrontPath} from './deployment';

function PagesUnavailable({checkout=false}:{checkout?:boolean}) {
  return <section className="placeholder-page container">
    <h1>{checkout ? '結帳' : '會員中心'}</h1>
    <p>{checkout ? '展示站提供購物車試算。正式下單與付款請前往官網。'
      : '會員登入、註冊、收藏與訂單查詢請前往官網。'}</p>
    <div>
      <a className="button" href="https://whose-bag.netlify.app/">前往正式官網</a>
      <a className="text-link" href={pageHref(checkout ? '/cart' : '/shop')}>{checkout ? '返回購物車' : '繼續逛商品'}</a>
    </div>
  </section>;
}

function StorefrontPage({path}:{path:string}) {
  if (isMemberPath(path)) return isPages && !['/terms','/privacy'].includes(path)
    ? <PagesUnavailable/> : <MemberPage path={path}/>;
  if (['/checkout',paymentPath,completePath].includes(path)) return isPages
    ? <PagesUnavailable checkout/> : <CheckoutPage step={path===paymentPath?3:path===completePath?4:2}/>;

  const product = /^\/(?:product|products)\/([a-z0-9-]+)$/i.exec(path);
  if (product) return <ProductDetailPage slug={product[1]}/>;
  if (path==='/shop'||path==='/search') return <ShopPage/>;
  if (path==='/cart') return <CartPage/>;
  if (path==='/contact') return <ContactPage/>;
  if (path==='/faq') return <FaqPage/>;
  if (path==='/') return <><HeroBanner/><CampaignSection/><div id="best-sellers"><BestSellerSection/></div>
    <AboutSection/><NewsSection/><SocialSection/><ServiceFeatures/></>;
  return <PlaceholderPage/>;
}

function App(){
  return <><Header/><main id="main">
    {isPages&&<p className="container muted">GitHub Pages 展示站 · 商品、庫存與金額為示範資料。</p>}
    <StorefrontPage path={storefrontPath()}/>
  </main><Footer/><LineFloatingButton/><Notice/></>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><MemberProvider><FavoritesProvider><CartProvider><App/></CartProvider></FavoritesProvider></MemberProvider></React.StrictMode>);
