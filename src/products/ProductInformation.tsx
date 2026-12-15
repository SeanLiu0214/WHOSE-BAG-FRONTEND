import {assetHref,pageHref} from '../deployment';
import {useState,type ReactNode} from 'react';
import {Check,ChevronDown} from 'lucide-react';
import {faqItems,resolveFaqText} from '../faq/content';
import {categories} from '../shop/catalog';
import type {ProductDetail,PublicImage} from './public-model';

const placeholder=assetHref('/assets/product-placeholder.svg');
const missing='此資訊尚未提供';

export function ProductPhoto({src,alt,loading}:{src?:string;alt:string;loading?:'lazy'}){
  const [failed,setFailed]=useState<string>();
  return <img src={src&&failed!==src?src:placeholder} alt={alt} loading={loading}
    onError={()=>{if(src&&failed!==src)setFailed(src);}}/>;
}

export function ProductGallery({images,variantImage,fallback,name}:{
  images:PublicImage[];variantImage?:PublicImage;fallback?:string;name:string;
}){
  const source=(image?:PublicImage)=>image?.url;
  const thumbnails=variantImage&&!images.some(i=>source(i)===source(variantImage))?[variantImage,...images]:images;
  const [selected,setSelected]=useState<string>();
  const image=thumbnails.find(i=>i.id===selected)??(variantImage?thumbnails.find(i=>source(i)===source(variantImage)):undefined)??thumbnails[0];
  return <div className="product-gallery">
    <div className="product-hero-image"><ProductPhoto src={source(image)||fallback} alt={image?.alt||name}/></div>
    {thumbnails.length>1&&<div className="product-thumbnails" role="group" aria-label="商品圖片">
      {thumbnails.map((item,index)=><button type="button" key={item.id} aria-label={'顯示圖片 '+(index+1)+(item.alt?' '+item.alt:'')}
        aria-pressed={image?.id===item.id} onClick={()=>setSelected(item.id)}>
        <ProductPhoto src={source(item)} alt="" loading="lazy"/>
      </button>)}
    </div>}
  </div>;
}

export function VariantChoices({variants,label,selected,onSelect,disabled=false}:{
  variants:{id:string;name:string;stock:number;image?:string}[];label:string;selected?:string;onSelect:(id:string)=>void;disabled?:boolean;
}){
  if(!variants.length||variants.length===1&&variants[0].id==='default')return null;
  return <fieldset className="product-variants" disabled={disabled}>
    <legend>{label}</legend>
    <div>{variants.map(option=><button type="button" key={option.id} aria-pressed={option.id===selected} onClick={()=>onSelect(option.id)}>
      {option.image&&<ProductPhoto src={option.image} alt="" loading="lazy"/>}
      <span>{option.name}{option.stock===0&&<small>售完</small>}</span>
      {option.id===selected&&<Check size={15} aria-hidden="true"/>}
    </button>)}</div>
  </fieldset>;
}

function Disclosure({title,children}:{title:string;children:ReactNode}){
  return <details className="product-disclosure">
    <summary>{title}<ChevronDown size={17} aria-hidden="true"/></summary>
    <div className="product-disclosure-content">{children}</div>
  </details>;
}

function SafeDescription({text}:{text:string}){
  return <div>{text.split('\n').filter(Boolean).map((line,i)=>{
    if(line.startsWith('## '))return <h3 key={i}>{line.slice(3)}</h3>;
    return <p key={i}>{line.split(/(!?\[[^\]]+\]\(https:\/\/[^\s)]+\)|\*\*[^*]+\*\*)/g).map((part,j)=>{
      if(part.startsWith('**')&&part.endsWith('**'))return <strong key={j}>{part.slice(2,-2)}</strong>;
      const link=/^(!?)\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(part);
      if(link)return link[1]?<ProductPhoto key={j} src={link[3]} alt={link[2]} loading="lazy"/>:<a key={j} href={link[3]}>{link[2]}</a>;
      return part;
    })}</p>;
  })}</div>;
}

export function productCategories(ids:string[]){
  return [...new Set(ids)].flatMap(id=>{
    const category=categories.find(([known])=>known===id);
    return category?[category]:[];
  });
}

function GuideText({id}:{id:string}){
  return faqItems.find(item=>item.id===id)?.answer.map((block,index)=><div key={index}>
    {block.heading&&<h4>{block.heading}</h4>}
    <p>{resolveFaqText(block.text)}</p>
    {block.list&&<ul>{block.list.map(line=><li key={line}>{line}</li>)}</ul>}
  </div>);
}

type DetailInfo=Pick<ProductDetail,'code'|'categories'|'description'|'detailImages'|'material'|'dimensions'|'weight'|'origin'|'features'|'specs'>;
export function ProductInformation({product:p}:{product:DetailInfo}){
  const {width,height,depth,custom}=p.dimensions??{};
  const measurements=([['寬',width],['高',height],['深',depth]] as const)
    .filter(([,value])=>typeof value==='number'&&value>0).map(([label,value])=>label+' '+value+' cm');
  const features=(p.features??[]).map(value=>value.trim()).filter(Boolean);
  const assigned=productCategories(p.categories);
  return <div className="product-information">
    <Disclosure title="商品詳細資訊">
      <Disclosure title="商品特色">
        {features.length?<ul>{features.map((feature,i)=><li key={i}>{feature}</li>)}</ul>:<p>{missing}</p>}
        {p.description?.trim()&&<SafeDescription text={p.description}/>}
        {p.detailImages?.map(image=><ProductPhoto key={image.id} src={image.url} alt={image.alt||image.name} loading="lazy"/>)}
      </Disclosure>
      <Disclosure title="材質"><p>{p.material?.trim()||missing}</p></Disclosure>
      <Disclosure title="尺寸">
        {measurements.length>0&&<p>{measurements.join(' ／ ')}</p>}
        {custom?.trim()&&<p>{custom}</p>}
        {!measurements.length&&!custom?.trim()&&<p>{missing}</p>}
        {p.weight!=null&&<p>重量 {p.weight} g</p>}
        {p.origin?.trim()&&<p>產地 {p.origin}</p>}
        {p.specs?.trim()&&<p>{p.specs}</p>}
      </Disclosure>
      <Disclosure title="編號"><p>{p.code?.trim()||missing}</p></Disclosure>
    </Disclosure>
    <Disclosure title="付款及配送">
      <Disclosure title="付款方式"><GuideText id="payment-methods"/></Disclosure>
      <Disclosure title="配送方式"><GuideText id="delivery-methods"/></Disclosure>
      <Disclosure title="運費與出貨"><GuideText id="shipping-fees"/><GuideText id="dispatch-time"/></Disclosure>
      <a className="text-link" href={pageHref("/faq")}>查看購物須知</a>
    </Disclosure>
    <Disclosure title="商品相關分類">
      {assigned.length?<ul className="product-category-links">{assigned.map(([id,name])=>
        <li key={id}><a className="text-link" href={pageHref('/shop?category='+encodeURIComponent(id))}>{name}</a></li>)}</ul>:<p>{missing}</p>}
    </Disclosure>
  </div>;
}
