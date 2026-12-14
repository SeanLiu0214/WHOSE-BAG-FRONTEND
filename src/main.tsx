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

function App(){const path=location.pathname.replace(/\/+$/, '') || '/';const product=/^\/(?:product|products)\/([a-z0-9-]+)$/i.exec(path);return <><Header/><main id="main">{isMemberPath(path)?<MemberPage path={path}/>:['/checkout',paymentPath,completePath].includes(path)?<CheckoutPage step={path===paymentPath?3:path===completePath?4:2}/>:product?<ProductDetailPage slug={product[1]}/>:path==='/search'?<ShopPage/>:location.pathname==='/'?<><HeroBanner/><CampaignSection/><div id="best-sellers"><BestSellerSection/></div><AboutSection/><NewsSection/><SocialSection/><ServiceFeatures/></>:location.pathname.replace(/\/+$/, '')==='/cart'?<CartPage/>:location.pathname.replace(/\/+$/, '')==='/shop'?<ShopPage/>:location.pathname.replace(/\/+$/, '')==='/contact'?<ContactPage/>:location.pathname.replace(/\/+$/, '')==='/faq'?<FaqPage/>:<PlaceholderPage/>}</main><Footer/><LineFloatingButton/><Notice/></>}
createRoot(document.getElementById('root')!).render(<React.StrictMode><MemberProvider><FavoritesProvider><CartProvider><App/></CartProvider></FavoritesProvider></MemberProvider></React.StrictMode>);
