import {pageHref} from '../deployment';
import {useEffect, useState} from 'react';
import {ArrowRight, Plus, Minus} from 'lucide-react';
import {SocialLink} from '../components/Navigation';
import {LINE_OFFICIAL_URL} from '../data';
import {faqItems as items,resolveFaqText as resolveText,type FaqItem} from './content';
import {faqCategories} from './content';
import './faq.css';

function FaqQuestion({item}:{item:FaqItem}){
  const [open,setOpen] = useState(false);
  return <article className={`faq-item${open?' is-open':''}`}>
    <h3><button id={`question-${item.id}`} className="faq-question" aria-expanded={open} aria-controls={`answer-${item.id}`} onClick={()=>setOpen(!open)}>
      <span>{item.question}</span>{open?<Minus aria-hidden="true" size={19}/>:<Plus aria-hidden="true" size={19}/>}
    </button></h3>
    <div id={`answer-${item.id}`} className="faq-answer" role="region" aria-labelledby={`question-${item.id}`} aria-hidden={!open} inert={!open}>
      <div className="faq-answer-inner"><div className="faq-answer-copy">{item.answer.map((block,index)=><div key={index} className={block.tone==='notice'?'faq-note':'faq-paragraph'}>
        {block.heading&&<h4>{block.heading}</h4>}<p>{resolveText(block.text)}</p>
        {block.list&&<ul>{block.list.map(text=><li key={text}>{text}</li>)}</ul>}
      </div>)}</div></div>
    </div>
  </article>;
}

export function FaqPage(){
  useEffect(()=>{
    const previousTitle=document.title;
    document.title='購物須知｜付款・配送・退換貨 FAQ｜WHOSE BAG';
    const description='WHOSE BAG 購物須知，提供付款方式、運費、配送、訂單修改、出貨時間、超商取貨及退換貨等常見問題說明。';
    const tags=[['meta[name="description"]',description],['meta[property="og:title"]',document.title],['meta[property="og:description"]',description]];
    const originals=tags.map(([selector,content])=>{const element=document.querySelector(selector);const old=element?.getAttribute('content');element?.setAttribute('content',content);return {element,old};});
    const id=location.hash.slice(1);
    if(id) document.getElementById(id)?.scrollIntoView();
    return ()=>{document.title=previousTitle;originals.forEach(({element,old})=>{if(old!==null&&old!==undefined)element?.setAttribute('content',old);});};
  },[]);
  return <div className="faq-page">
    <header className="faq-hero container"><h1>購物須知</h1><p className="eyebrow">SHOPPING GUIDE</p><p className="faq-subtitle">關於付款、配送、訂單與退換貨的常見問題</p></header>
    <div className="container faq-container">
      <nav className="faq-breadcrumb" aria-label="麵包屑"><a href={pageHref("/")}>首頁</a><span aria-hidden="true">›</span><span aria-current="page">購物須知</span></nav>
      <nav className="faq-categories" aria-label="購物須知分類">{faqCategories.map(category=><a key={category.id} href={`#${category.id}`} onClick={event=>{event.preventDefault();history.replaceState(null,'',`#${category.id}`);const section=document.getElementById(category.id);section?.focus({preventScroll:true});section?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}}>{category.label}</a>)}</nav>
      <div id="questions" className="faq-content">{faqCategories.map((category,index)=><section key={category.id} id={category.id} className="faq-category" tabIndex={-1} aria-labelledby={`category-${category.id}`}>
        <h2 id={`category-${category.id}`}><span aria-hidden="true">{String(index+1).padStart(2,'0')}</span>{category.label}</h2>
        <div>{items.filter(item=>item.category===category.id).map(item=><FaqQuestion key={item.id} item={item}/>)}</div>
      </section>)}</div>
      <section className="faq-service" aria-labelledby="faq-service-title"><p className="eyebrow">HERE TO HELP</p><h2 id="faq-service-title">還有其他問題嗎？</h2><p>如果以上內容沒有解決您的問題，歡迎與 WHOSE BAG 聯絡。</p><div className="faq-service-actions"><a className="button" href={pageHref("/contact")}>聯絡我們<ArrowRight size={17}/></a><SocialLink label="LINE 客服" url={LINE_OFFICIAL_URL} className="button faq-line">LINE 客服<ArrowRight size={17}/></SocialLink></div>{!LINE_OFFICIAL_URL&&<p className="faq-line-note">官方連結尚未開放，請在 LINE 搜尋 @whosebag。</p>}<p><a href="https://cpc.ey.gov.tw/" target="_blank" rel="noopener noreferrer" className="text-link">行政院消費者保護會｜消費資訊與諮詢</a></p></section>
    </div>
  </div>;
}
