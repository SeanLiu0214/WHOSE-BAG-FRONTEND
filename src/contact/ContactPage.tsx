import {useRef, useState, type FormEvent} from 'react';
import {ArrowRight} from 'lucide-react';
import {LINE_OFFICIAL_URL} from '../data';
import {SocialLink} from '../components/Navigation';
import {isPages} from '../deployment';
import './contact.css';

const fields = [
  {name:'name', label:'姓名', placeholder:'請輸入您的姓名', autoComplete:'name'},
  {name:'phone', label:'聯絡電話', placeholder:'請輸入您的聯絡電話', type:'tel', autoComplete:'tel'},
  {name:'email', label:'E-mail', placeholder:'請輸入您的 E-mail', type:'email', autoComplete:'email'},
  {name:'category', label:'問題類型', placeholder:'請選擇問題類型'},
  {name:'order', label:'訂單編號', placeholder:'若為訂單相關問題，請填寫訂單編號'},
  {name:'message', label:'留言訊息', placeholder:'請簡單描述您遇到的問題或想詢問的內容'},
] as const;
const categories = ['商品問題','訂單問題','付款問題','配送問題','退換貨問題','會員問題','合作洽詢','其他問題'];
type Field = typeof fields[number]['name'];
type Values = Record<Field,string>;
type Status = 'idle' | 'loading' | 'success' | 'error';

// Replace this adapter with a verified backend integration (and CAPTCHA token) later.
// Preview validates locally only; it never transmits or persists personal information.
export async function submitContact(_values: Values): Promise<{delivered:boolean}> {
  await new Promise(resolve => setTimeout(resolve, 650));
  return {delivered:false};
}

export function ContactPage(){
  const [values,setValues] = useState<Values>({name:'',phone:'',email:'',category:'',order:'',message:''});
  const [errors,setErrors] = useState<Partial<Values>>({});
  const [status,setStatus] = useState<Status>('idle');
  const [delivered,setDelivered] = useState(false);
  const submitting = useRef(false);
  async function handleSubmit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(submitting.current) return;
    const next:Partial<Values> = {};
    if(!values.name.trim()) next.name='請輸入姓名';
    if(!values.phone.trim()) next.phone='請輸入聯絡電話';
    if(!values.email.trim()) next.email='請輸入 E-mail';
    else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) next.email='請輸入正確的 E-mail 格式';
    if(!values.category) next.category='請選擇問題類型';
    if(!values.message.trim()) next.message='請輸入留言內容';
    setErrors(next);
    if(Object.keys(next).length){
      setStatus('idle');
      event.currentTarget.querySelector<HTMLElement>(`[name="${Object.keys(next)[0]}"]`)?.focus();
      return;
    }
    submitting.current=true;
    setStatus('loading');
    try {
      const result = await submitContact(values);
      setDelivered(result.delivered);
      setStatus('success');
    } catch {
      setStatus('error');
    } finally {
      submitting.current=false;
    }
  }
  return <div className="contact-page container">
    <header className="contact-title"><h1>聯絡我們</h1><p className="eyebrow">CONTACT US</p></header>
    <div className="contact-intro"><p>親愛的顧客您好，</p><p>如有商品、訂單、付款、配送或其他購物相關問題，歡迎透過下方表單留言，或直接使用 LINE 線上客服與我們聯絡。</p><p>收到您的訊息後，我們將盡快為您回覆。</p></div>
    <div className="contact-layout">
      <section className="contact-service" aria-labelledby="contact-service-title">
        <h2 id="contact-service-title">客服資訊</h2><p className="eyebrow">CUSTOMER SERVICE</p>
        <dl><div><dt>LINE 客服</dt><dd><SocialLink label="LINE 客服 @whosebag" url={LINE_OFFICIAL_URL}>@whosebag</SocialLink></dd></div><div><dt>客服電話</dt><dd><a href="tel:0939313040">0939-313-040</a></dd></div><div><dt>服務時間</dt><dd>週一至週五<br/>09:00–20:00</dd></div></dl>
      </section>
      <section className="contact-form-section" aria-labelledby="contact-form-title">
        <h2 id="contact-form-title">留言給我們</h2><p className="contact-description">請填寫以下資料，我們收到訊息後將盡快與您聯絡。</p>
        <p className="contact-preview-note" id="contact-preview-note">{isPages
          ? '展示表單僅驗證格式。請使用測試用資料。如需協助，請撥打客服電話，或在 LINE 搜尋 @whosebag。'
          : '表單目前開放操作預覽，留言尚不會寄出。如需協助，請撥打客服電話，或在 LINE 搜尋 @whosebag。'}</p>
        <form name="contact" noValidate onSubmit={handleSubmit} aria-describedby="contact-preview-note" aria-busy={status==='loading'}>
          <input type="hidden" name="form-name" value="contact"/>
          <div className="contact-fields">{fields.map(field=>{
            const props = {id:`contact-${field.name}`,name:field.name,value:values[field.name],placeholder:field.placeholder,required:field.name!=='order',disabled:status==='loading','aria-invalid':!!errors[field.name],'aria-describedby':errors[field.name]?`contact-${field.name}-error`:undefined,onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>{setValues({...values,[field.name]:event.target.value});setErrors({...errors,[field.name]:undefined});setStatus('idle');}};
            return <div className={`contact-field contact-field-${field.name}`} key={field.name}>
              <label htmlFor={props.id}>{field.label}{field.name!=='order'&&<span aria-hidden="true"> *</span>}{field.name==='order'&&<small>（選填）</small>}</label>
              {field.name==='category'?<select {...props}><option value="">請選擇問題類型</option>{categories.map(category=><option key={category}>{category}</option>)}</select>:field.name==='message'?<textarea {...props}/>:<input {...props} type={'type' in field?field.type:'text'} autoComplete={'autoComplete' in field?field.autoComplete:undefined}/>}
              {errors[field.name]&&<p className="contact-error" id={`contact-${field.name}-error`}>{errors[field.name]}</p>}
            </div>;
          })}</div>
          {/* Future CAPTCHA belongs here; no decorative or nonfunctional challenge. */}
          <button className="button contact-submit" disabled={status==='loading'} type="submit">{status==='loading'?'傳送中...':'送出留言'}<ArrowRight size={17}/></button>
          <div aria-live="polite" aria-atomic="true">{status==='success'&&<p className="contact-result">{delivered?'留言已送出，我們將盡快與您聯絡。':'表單驗證完成。此為操作預覽，留言尚未寄出；需要客服協助時，請透過電話或 LINE 聯絡我們。'}</p>}</div>
          {status==='error'&&<p className="contact-error contact-result" role="alert">留言未能送出，您填寫的內容已保留在本頁。請稍後重試，或直接聯絡客服。</p>}
        </form>
        <aside className="contact-line"><h3>想更快取得協助？</h3><p>加入 WHOSE BAG LINE 官方帳號，可直接與客服聯絡。</p><SocialLink label="LINE 線上客服" url={LINE_OFFICIAL_URL} className="text-link">LINE 線上客服<ArrowRight size={17}/></SocialLink>{!LINE_OFFICIAL_URL&&<p className="contact-line-note">官方連結尚未開放，請在 LINE 搜尋 @whosebag。</p>}</aside>
      </section>
    </div>
  </div>;
}
