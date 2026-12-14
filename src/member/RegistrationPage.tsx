import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {ArrowRight, Check, ChevronRight, CircleCheck, Eye, EyeOff, Mail, ShieldCheck} from 'lucide-react';
import {isCheckoutReturn,isProductReturn, clearMemberNext, memberReturnPath} from './login-service';
import {useRegistrationService, type RegistrationDetails, type RegistrationStatus} from './registration-service';
import {canRegister, policyVersions} from './MemberAuth';
import {MemberTerms, termsAvailable} from './MemberTerms';
import './registration.css';

const steps = ['會員條款', '填寫資料', '帳號開通', '註冊完成'];
const stateKey = 'whose-bag-registration-v1';
type Service = ReturnType<typeof useRegistrationService>;

function registrationHref(path: string, next: string) {
  return path + (next === '/account' ? '' : '?next=' + encodeURIComponent(next));
}

type RegistrationState = {
  termsAcceptedAt?: string;
  termsVersion?:string;
  privacyVersion?:string;
  profile?: {name: string; email: string; phone: string; birthday: string};
};

function readState(): RegistrationState {
  try { return JSON.parse(sessionStorage.getItem(stateKey) || '{}') as RegistrationState; }
  catch { return {}; }
}

function saveState(state: RegistrationState) {
  sessionStorage.setItem(stateKey, JSON.stringify(state));
}

function registrationPath(path: string) {
  if (path === '/register/terms') return 'terms';
  if (path === '/register') return 'form';
  if (path === '/register/verify') return 'verify';
  if (path === '/register/complete') return 'complete';
  return 'terms';
}

function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  if (!domain) return '';
  return `${name.slice(0, 1)}${'*'.repeat(Math.min(Math.max(name.length - 1, 3), 8))}@${domain}`;
}

function Stepper({current, termsHref}: {current: number; termsHref: string}) {
  return <>
    <ol className="register-steps" aria-label="註冊進度">
      {steps.map((label, index) => <li key={label} className={index < current ? 'is-done' : index === current ? 'is-current' : ''}
        aria-current={index === current ? 'step' : undefined}>
        <span className="register-step-number">{index < current ? <Check size={15} aria-hidden="true"/> : index + 1}</span>
        {index === 0 && current === 1 ? <a className="register-step-label" href={termsHref}>{label}</a> : <span className="register-step-label">{label}</span>}
      </li>)}
    </ol>
    <p className="register-mobile-progress">第 {current + 1} 步／共 4 步・{steps[current]}</p>
  </>;
}

function Card({title, description, children}: {title: string; description?: string; children: ReactNode}) {
  return <section className="register-card" aria-labelledby="register-card-title">
    <div className="register-card-heading"><h2 id="register-card-title">{title}</h2>{description && <p>{description}</p>}</div>
    {children}
  </section>;
}

function TermsStep({state, loginHref, onContinue}: {state: RegistrationState; loginHref: string; onContinue: () => void}) {
  const [accepted, setAccepted] = useState(Boolean(state.termsAcceptedAt && state.termsVersion === policyVersions.termsVersion && state.privacyVersion === policyVersions.privacyVersion));
  const [error, setError] = useState('');
  function continueRegistration() {
    if (!termsAvailable) return;
    if (!accepted) { setError('請先閱讀並同意會員服務條款及隱私權政策。'); return; }
    onContinue();
  }
  return <Card title="會員條款" description="請先閱讀會員服務條款及隱私權政策，確認同意後繼續註冊。">
    {termsAvailable ? <>
      <p className="register-reading-hint" id="register-reading-hint">向下捲動閱讀完整條款。</p>
      <div className="register-terms" role="region" aria-label="WHOSE BAG 會員服務條款" aria-describedby="register-reading-hint" tabIndex={0}><MemberTerms/></div>
    </> : <p className="register-error" role="alert">會員條款目前無法載入，請稍後再試。</p>}
    <div className="register-policy-links">
      <a href="/terms" target="_blank" rel="noopener">會員服務條款 <ChevronRight size={14}/></a>
      <a href="/privacy" target="_blank" rel="noopener">隱私權政策 <ChevronRight size={14}/></a>
    </div>
    {!canRegister && <p className="register-policy-notice">隱私權政策或版本尚未設定，目前可預覽註冊表單。</p>}
    <label className="register-check"><input type="checkbox" checked={accepted} disabled={!termsAvailable} onChange={event => {setAccepted(event.target.checked); setError('');}}/>
      <span>我已閱讀並同意會員服務條款及隱私權政策</span></label>
    {error && <p className="register-error" role="alert">{error}</p>}
    <div className="register-actions">
      <a className="register-secondary" href={loginHref}>返回會員登入</a>
      <button className="button register-primary" type="button" disabled={!termsAvailable} onClick={continueRegistration}>同意並繼續 <ArrowRight size={16}/></button>
    </div>
  </Card>;
}

function TextField({label, name, type = 'text', placeholder, required, defaultValue, autoComplete, error, inputMode, pattern, readOnly, min, max}: {
  label: string; name: string; type?: string; placeholder: string; required?: boolean; defaultValue?: string;
  autoComplete?: string; error?: string; inputMode?: 'numeric' | 'email' | 'text'; pattern?: string; readOnly?:boolean; min?:string; max?:string;
}) {
  const id = `register-${name}`;
  const errorId = `${id}-error`;
  return <div className="register-field">
    <label htmlFor={id}>{label}{required && <span className="register-required">必填</span>}</label>
    <input id={id} name={name} type={type} placeholder={placeholder} required={required} readOnly={readOnly} defaultValue={defaultValue}
      autoComplete={autoComplete} inputMode={inputMode} pattern={pattern} min={min} max={max} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}/>
    {error && <p id={errorId} className="register-error">{error}</p>}
  </div>;
}

function RegistrationForm({state, next, onBack, service}: {state: RegistrationState; next: string; onBack: () => void; service:Service}) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const profile = {...state.profile, name:state.profile?.name || service?.name, email:service?.verifiedEmail || state.profile?.email};
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit'}).format();
  const blocker = !canRegister ? '會員條款版本與隱私權政策尚未設定完成，目前無法送出註冊資料。' : !service?.ready ? '會員驗證服務尚未就緒，請稍後再試。' : '';
  const draft = useRef<RegistrationState['profile']>(undefined);

  function saveProfile(data: FormData) {
    draft.current = {
      name: String(data.get("name") ?? "").trim(),
      email: String(data.get("email") ?? "").trim(),
      phone: String(data.get("phone") ?? "").trim(),
      birthday: String(data.get("birthday") ?? ""),
    };
    saveState({...state, profile: draft.current});
    return draft.current;
  }

  useEffect(() => {
    const clearPasswords = () => {
      for (const input of document.querySelectorAll<HTMLInputElement>("#register-password, #register-confirmation")) input.value = "";
    };
    window.addEventListener("pagehide", clearPasswords);
    window.addEventListener("pageshow", clearPasswords);
    return () => {
      window.removeEventListener("pagehide", clearPasswords);
      window.removeEventListener("pageshow", clearPasswords);
    };
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (busy || !service?.ready || !canRegister) return;
    const safeProfile = saveProfile(data);
    const {name, email, phone, birthday} = safeProfile;
    const password = String(data.get('password') || '');
    const confirmation = String(data.get('confirmation') || '');
    const errors: Record<string, string> = {};
    if (!name) errors.name = '請輸入姓名。';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = '請輸入有效的電子郵件地址。';
    if (phone && !/^09\d{8}$/.test(phone)) errors.phone = '請輸入有效的手機號碼。';
    if (birthday && (birthday < '1900-01-01' || birthday > today)) errors.birthday = '請填寫有效生日，日期不可晚於今天。';
    if (!service.social && !password) errors.password = '請設定登入密碼。';
    if (!service.social && password !== confirmation) errors.confirmation = '兩次輸入的密碼不一致，請重新確認。';
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('請檢查以下資料後再繼續。');
      const first = Object.keys(errors)[0];
      form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    for (const input of form.querySelectorAll<HTMLInputElement>("#register-password, #register-confirmation")) input.value = "";
    setBusy(true);
    const details: RegistrationDetails = {name, email, phone, birthday, password, termsAcceptedAt: state.termsAcceptedAt || ''};
    void service.start(details).then(result => {
      if (!result.ok) {
        setError(result.error === 'email_exists' ? '此電子郵件已註冊，請登入或使用忘記密碼功能。' : '目前無法送出資料，請稍後再試。');
        return;
      }
      location.assign(registrationHref('/register/verify', next));
    }).catch(() => setError('目前無法送出資料，請稍後再試。')).finally(() => setBusy(false));
  }

  return <Card title="填寫會員資料" description="請輸入正確資料，Email 將作為您的會員帳號及開通信箱。">
    <form className="register-form" onSubmit={submit} onChange={event => saveProfile(new FormData(event.currentTarget))} noValidate>

      {error && <p className="register-form-alert" role="alert">{error}</p>}
      <TextField label="姓名" name="name" placeholder="請輸入姓名" required autoComplete="name" defaultValue={profile?.name} error={fieldErrors.name}/>
      <TextField label="電子郵件" name="email" type="email" placeholder="請輸入常用電子郵件" required inputMode="email" autoComplete="email" defaultValue={profile?.email} readOnly={!!service?.verifiedEmail} error={fieldErrors.email}/>
      <TextField label="手機號碼（選填）" name="phone" type="tel" placeholder="請輸入手機號碼" inputMode="numeric" autoComplete="tel" pattern="09[0-9]{8}" defaultValue={profile?.phone} error={fieldErrors.phone}/>
      {!service?.social && <>      <div className="register-field register-password-field">
        <label htmlFor="register-password">設定密碼<span className="register-required">必填</span></label>
        <div className="register-password-input"><input id="register-password" name="password" type={showPassword ? 'text' : 'password'} placeholder="請設定登入密碼" required disabled={!service} autoComplete="new-password" aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? "register-password-error" : undefined}/>
          <button type="button" disabled={!service} aria-label={showPassword ? '隱藏密碼' : '顯示密碼'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>
        {fieldErrors.password && <p className="register-error" id="register-password-error">{fieldErrors.password}</p>}
        <small>返回此頁時，請重新輸入密碼。</small>
      </div>
      <div className="register-field register-password-field">
        <label htmlFor="register-confirmation">確認密碼<span className="register-required">必填</span></label>
        <div className="register-password-input"><input id="register-confirmation" name="confirmation" type={showConfirmation ? 'text' : 'password'} placeholder="請再次輸入密碼" required disabled={!service} autoComplete="new-password" aria-invalid={Boolean(fieldErrors.confirmation)} aria-describedby={fieldErrors.confirmation ? "register-confirmation-error" : undefined}/>
          <button type="button" disabled={!service} aria-label={showConfirmation ? '隱藏確認密碼' : '顯示確認密碼'} onClick={() => setShowConfirmation(value => !value)}>{showConfirmation ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>
        {fieldErrors.confirmation && <p className="register-error" id="register-confirmation-error">{fieldErrors.confirmation}</p>}
      </div>
      </>}
      <TextField label="生日（選填）" name="birthday" type="date" placeholder="" autoComplete="bday" defaultValue={profile?.birthday} min="1900-01-01" max={today} error={fieldErrors.birthday}/>
      {blocker && <p id="register-submit-status" className="register-service-unavailable" role="status">{blocker}</p>}
      <div className="register-actions">
        <button className="register-secondary" type="button" onClick={onBack}>上一步</button>
        <button className="button register-primary" type="submit" disabled={busy || Boolean(blocker)} aria-describedby={blocker ? "register-submit-status" : undefined}>{busy ? '處理中…' : '確認資料並繼續'} <ArrowRight size={16}/></button>
      </div>
      <div id="clerk-captcha"/>
      <p className="register-privacy-note"><ShieldCheck size={15}/> 密碼不會保存在瀏覽器儲存空間。</p>
    </form>
  </Card>;
}

function VerifyStep({pending, onBack, service}: {pending: Extract<RegistrationStatus, {stage: "pending"}>; onBack: () => void; service:Service}) {
  const [notice, setNotice] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [timing, setTiming] = useState(pending);
  const [now, setNow] = useState(Date.now);
  const cooldown = Math.max(0, Math.ceil((timing.resendAt - now) / 1000));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  function resend() {
    if (!service || busy || cooldown) return;
    setNotice("");
    setError("");
    setBusy(true);
    void service.resend(pending.email).then(result => {
      if (result.ok) {
        setTiming(result.pending);
        setNow(Date.now());
        setCode('');
        setNotice('驗證碼已重新寄送，請查看電子郵件。');
      }
      else setError('目前無法寄送驗證碼，請稍後再試或聯絡客服。');
    }).catch(() => setError('目前無法寄送驗證碼，請稍後再試或聯絡客服。')).finally(() => setBusy(false));
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!service || busy) return;
    setNotice("");
    setError("");
    if (!/^\d{6}$/.test(code)) { setError('請輸入 6 位數驗證碼。'); return; }
    setBusy(true);
    void service.verify(code, pending.email).then(result => {
      if (!result.ok) {
        setError(result.error === 'invalid_code' ? '驗證碼錯誤，請重新輸入。' : result.error === 'expired_code' ? '驗證碼已過期，請重新取得驗證碼。' : '目前無法完成帳號開通，請稍後再試。');
        return;
      }
    }).catch(() => setError('目前無法完成帳號開通，請稍後再試。')).finally(() => setBusy(false));
  }

  function back() {
    if (!service || busy) return;
    setBusy(true);
    void service.cancel().then(onBack).catch(() => setError("目前無法返回，請稍後再試。")).finally(() => setBusy(false));
  }

  return <Card title="帳號開通" description="驗證碼已寄送至您的電子郵件。請查看信箱，輸入驗證碼完成帳號開通。">
      <div className="register-email-note"><span className="register-icon-box"><Mail size={20}/></span><div><small>驗證信寄送至</small><strong>{maskEmail(pending.email)}</strong></div><button type="button" onClick={back} disabled={busy}>更正 Email</button></div>
      <form className="register-form" onSubmit={verify}>
        {error && <p className="register-form-alert" role="alert">{error}</p>}
        {notice && <p className="register-form-success" role="status">{notice}</p>}
        <div className="register-field"><label htmlFor="register-code">電子郵件驗證碼<span className="register-required">必填</span></label>
          <input id="register-code" name="code" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="請輸入 6 位數驗證碼" maxLength={6} aria-describedby="register-code-help"/>
          <small id="register-code-help">可直接貼上信件中的 6 位數驗證碼。</small>
        </div>

        <button className="register-resend" type="button" onClick={resend} disabled={busy || cooldown > 0}>{cooldown ? `尚未收到驗證碼？${cooldown} 秒後可重新寄送` : "重新寄送驗證碼"}</button>
        <div className="register-actions"><button className="register-secondary" type="button" onClick={back} disabled={busy}>上一步</button><button className="button register-primary" type="submit" disabled={busy || code.length !== 6}>{busy ? '驗證中…' : '驗證並開通帳號'} <ArrowRight size={16}/></button></div>
      </form>
  </Card>;
}

function CompleteStep({completed, next}: {completed: Extract<RegistrationStatus, {stage: "complete"}>; next: string}) {
  return <Card title="註冊完成" description={completed.signedIn ? `您好，${completed.name}` : '您的 WHOSE BAG 會員帳號已開通，歡迎加入。'}>
    <div className="register-complete"><span><CircleCheck size={34}/></span><h3>{completed.signedIn ? '歡迎加入 WHOSE BAG' : '帳號已開通'}</h3>
      <p>{completed.signedIn ? '您的會員帳號已準備就緒。' : '帳號已開通，請登入會員帳號。'}</p>
      <div className="register-actions"><a className="button register-primary-link" href={completed.signedIn ? next : registrationHref('/login', next)}>{completed.signedIn ? (isProductReturn(next) ? '返回商品' : next.startsWith('/account') ? '前往會員中心' : '返回購物流程') : '前往登入'} <ArrowRight size={16}/></a><a className="register-secondary" href="/shop">開始逛逛</a></div>
    </div>
  </Card>;
}

export function isRegistrationPath(path: string) {
  return ['/register', '/register/terms', '/register/verify', '/register/complete'].includes(path) || path.startsWith('/member/register/');
}

export function RegistrationPage({path}: {path: string}) {
  const step = registrationPath(path);
  const [state, setState] = useState(readState);
  const service = useRegistrationService();
  const navigation = useRef('');
  const status = service?.status() ?? {stage:'idle' as const};
  const next = memberReturnPath(new URLSearchParams(location.search).get('next'));
  const stepIndex = {terms: 0, form: 1, verify: 2, complete: 3}[step];

  const href = (path: string) => registrationHref(path, next);
  const stage = typeof status === 'object' ? status.stage : status;
  const redirect = stage === 'signed-in' || stage === 'complete' && step === 'terms' ? next
    : stage === 'loading' || stage === 'unavailable' ? ''
    : step !== 'terms' && state.termsAcceptedAt && canRegister &&
      (state.termsVersion !== policyVersions.termsVersion || state.privacyVersion !== policyVersions.privacyVersion) ? '/register/terms'
    : stage === 'complete' && step !== 'complete' ? '/register/complete'
    : stage === 'pending' && step !== 'verify' ? '/register/verify'
    : stage === 'activate' && step === 'form' ? '/register/verify'
    : stage === 'idle' && step !== 'terms' && !state.termsAcceptedAt ? '/register/terms'
    : stage === 'idle' && (step === 'verify' && !state.profile || step === 'complete') ? '/register'
    : '';

  useEffect(() => {
    document.title = '加入會員｜WHOSE BAG';
    const target = redirect.startsWith('/register') ? registrationHref(redirect, next) : redirect;
    if (target && navigation.current !== target) {
      navigation.current = target;
      location.replace(target);
    }
  }, [next, redirect]);

  const resumeShopping = (isCheckoutReturn(next)||isProductReturn(next)) && step === 'complete' &&
    typeof status === 'object' && status.stage === 'complete' && status.signedIn;
  useEffect(() => {
    if (!resumeShopping) return;
    const timer = window.setTimeout(() => location.replace(next), 1800);
    return () => window.clearTimeout(timer);
  }, [next,resumeShopping]);

  function acceptTerms() {
    const updated = {...state, ...policyVersions, termsAcceptedAt: new Date().toISOString()};
    saveState(updated);
    setState(updated);
    location.assign(href('/register'));
  }

  if (redirect) return null;
  if (status === "loading" || status === "unavailable") return <div className="member-page container"><p role="status">{status === "loading" ? "正在確認註冊進度…" : "目前無法確認註冊進度，請重新整理後再試。"}</p></div>;

  return <div className="member-page member-register-page container">
    <nav className="member-crumb" aria-label="麵包屑"><a href="/">首頁</a><ChevronRight size={13} aria-hidden="true"/><a href="/login">會員中心</a><ChevronRight size={13} aria-hidden="true"/><span aria-current="page">加入會員</span></nav>
    <header className="member-heading register-heading"><p className="eyebrow">CREATE ACCOUNT</p><h1>加入會員</h1><p>完成以下步驟，建立 WHOSE BAG 會員帳號。</p></header>
    <Stepper current={stepIndex} termsHref={href("/register/terms")}/>
    <div className="register-content">
      {step === 'terms' && <TermsStep state={state} loginHref={href("/login")} onContinue={acceptTerms}/>} 
      {step === 'form' && <RegistrationForm service={service} state={state} next={next} onBack={() => location.assign(href("/register/terms"))}/>} 
      {step === 'verify' && status.stage === 'pending' && <VerifyStep service={service} pending={status} onBack={() => location.assign(href("/register"))}/>} 
      {step === 'verify' && status.stage === 'activate' && service && <Activation onActivate={service.activate} next={next}/>}
      {step === 'verify' && status.stage === 'idle' && <Card title="帳號開通" description="若已完成電子郵件驗證，請登入以繼續開通。">
        <a className="register-secondary" href={href("/register")}>返回填寫會員資料</a>
      </Card>}
      {step === 'complete' && status.stage === 'complete' && <CompleteStep completed={status} next={next}/>} 
      <p className="register-login-link">已經是會員？ <a href={href("/login")}>登入會員</a></p>
      {isCheckoutReturn(next) && <p className="register-login-link"><a href="/cart" onClick={clearMemberNext}>返回購物車</a></p>}
    </div>
  </div>;
}

function Activation({onActivate, next}: {onActivate: NonNullable<Service>['activate']; next:string}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  return <Card title="帳號開通" description="電子郵件已驗證。確認開通後，即可使用會員功能。">
    {error && <p role="alert" className="register-error">{error}</p>}
    <button className="button register-primary" type="button" disabled={busy || !canRegister} onClick={async () => {
      setBusy(true);
      setError('');
      try {
        await onActivate();
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        const messages:Record<string,string> = {
          ownership_conflict:'此電子郵件已有會員紀錄，請以原帳號登入或聯絡客服。',
          consent_required:'請回到第一步，重新閱讀並同意目前版本的條款與隱私權政策。',
          policies_unavailable:'會員服務尚未讀到目前的政策版本，請稍後重試。',
          unconfigured:'會員服務設定尚未生效，請稍後重試。',
          invalid_profile:'請返回填寫會員資料，檢查姓名、手機號碼和生日。',
          email_mismatch:'請返回填寫會員資料，確認電子郵件與目前登入帳號一致。',
          unauthorized:'登入已逾時，請重新登入後再繼續。',
        };
        setError(messages[code] ?? '目前無法開通帳號，請稍後重試。');
        setBusy(false);
      }
    }}>確認開通帳號</button>
    <a className="register-secondary" href={registrationHref("/register",next)}>返回填寫會員資料</a>
  </Card>;
}





