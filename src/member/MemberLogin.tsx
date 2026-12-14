import {useRef, useState, type FormEvent} from 'react';
import {Eye, EyeOff} from 'lucide-react';
import {errorCode, useMember} from './MemberAuth';
import {isCheckoutReturn, clearMemberNext, expiredMessage} from './login-service';
import './login.css';

const providers = [{name:'Google', icon:'/assets/login/google.svg'}, {name:'LINE', icon:'/assets/login/line.png'}] as const;
type Step = 'login'|'recovery'|'reset'|'email-code'|'second-code'|'totp'|'oauth-factor';

export function MemberLogin({next, path = '/login'}: {next: string; path?:string}) {
  const auth = useMember();
  const [step, setStep] = useState<Step>(path === '/login' ? new URLSearchParams(location.search).has('oauth_factor') ? 'oauth-factor' : 'login' : 'recovery');
  const [showPassword, setShowPassword] = useState(false);
  const checkout = isCheckoutReturn(next);
  const query = new URLSearchParams(location.search);
  const failure = '登入未完成，請重新登入後繼續結帳。';
  const [message, setMessage] = useState(query.has('oauth_error')
    ? checkout ? failure : '第三方授權未完成，請重新登入或改用其他方式。'
    : checkout && query.has('expired') ? expiredMessage : '');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const lock = useRef(false);

  async function run(action: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) {
      const code = errorCode(error);
      setMessage(code === 'form_code_incorrect' ? '驗證碼錯誤，請重新輸入。' :
        code === 'verification_expired' ? '驗證碼已過期，請重新寄送。' :
        checkout && step === 'login' ? failure :
        code === 'form_password_incorrect' || code === 'form_identifier_not_found' ? '電子郵件或密碼錯誤，請重新確認。' :
        code === 'too_many_requests' ? '嘗試次數過多，請稍後再試。' :
        '目前無法完成操作，請確認資料後重試。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const identifier = String(data.get('email') || email).trim();
    const password = String(data.get('password') || '');
    const code = String(data.get('code') || '').trim();
    const signIn = auth?.signIn;
    if (!auth?.ready || !signIn || !auth.activateSignIn) return;
    const setActive = auth.activateSignIn;
    const verify = path === '/resend-verification';
    await run(async () => {
      auth.saveNext(next);
      if (step === 'recovery') {
        await signIn.create({identifier, strategy:verify ? 'email_code' : 'reset_password_email_code'});
        setEmail(identifier);
        setStep(verify ? 'email-code' : 'reset');
        return;
      }
      if (step === 'oauth-factor') {
        await sendFactor();
        setStep(signIn.status === 'needs_first_factor' ? 'email-code' : 'second-code');
        return;
      }
      const result = step === 'login' ? await signIn.create({identifier,password})
        : step === 'second-code' || step === 'totp'
          ? await signIn.attemptSecondFactor({strategy:step === 'totp' ? 'totp' : 'email_code',code})
          : await signIn.attemptFirstFactor(step === 'reset'
            ? {strategy:'reset_password_email_code',code,password} : {strategy:'email_code',code});
      if (result.status === 'complete' && result.createdSessionId) {
        await setActive({session:result.createdSessionId});
        location.replace('/auth/continue');
      } else if (result.status === 'needs_first_factor' && result.supportedFirstFactors?.some(factor => factor.strategy === 'email_code')) {
        await sendFactor();
        setStep('email-code');
      } else if (result.status === 'needs_second_factor' || result.status === 'needs_client_trust') {
        if (result.supportedSecondFactors?.some(factor => factor.strategy === 'email_code')) {
          await sendFactor();
          setStep('second-code');
        } else if (result.supportedSecondFactors?.some(factor => factor.strategy === 'totp')) {
          setStep('totp');
        } else setMessage('此帳號需要其他驗證步驟，請聯絡客服。');
      } else {
        setMessage('此帳號需要其他驗證步驟，請聯絡客服。');
      }
    });
  }

  async function sendFactor() {
    const attempt = auth?.signIn;
    if (!attempt) throw new Error('missing_sign_in');
    if (attempt.status === 'needs_second_factor' || attempt.status === 'needs_client_trust') {
      const factor = attempt.supportedSecondFactors?.find(item => item.strategy === 'email_code');
      if (factor?.strategy !== 'email_code') throw new Error('unsupported_factor');
      await attempt.prepareSecondFactor({strategy:'email_code',emailAddressId:factor.emailAddressId});
    } else {
      const factor = attempt.supportedFirstFactors?.find(item => item.strategy === 'email_code');
      if (factor?.strategy !== 'email_code') throw new Error('unsupported_factor');
      await attempt.prepareFirstFactor({strategy:'email_code',emailAddressId:factor.emailAddressId});
    }
  }
  const title = step === 'reset' ? '重設密碼' : path === '/resend-verification' ? '重發會員認證信' :
    step === 'recovery' ? '忘記密碼' : '會員登入';
  const codeStep = ['reset','email-code','second-code','totp'].includes(step);
  return <>
    <section className="member-login-card" aria-labelledby="member-login-title">
      <h2 id="member-login-title">{title}</h2>
      {path === '/login' && <p className="member-login-intro">登入您的帳號，享受專屬購物體驗。</p>}
      {!auth && <p className="login-notice">本機尚未設定會員登入服務。</p>}
      <form className="member-login-form" onSubmit={submit} aria-busy={busy}>
        {!codeStep && step !== 'oauth-factor' && <div className="login-field">
          <label htmlFor="login-email">電子郵件</label>
          <input id="login-email" name="email" type="email" autoComplete="username" placeholder="請輸入電子郵件" defaultValue={email} required/>
        </div>}
        {step === 'oauth-factor' && <p>請驗證電子郵件以完成第三方登入。</p>}
        {codeStep && <div className="login-field">
          <label htmlFor="login-code">{step === 'totp' ? '驗證器代碼' : '電子郵件驗證碼'}</label>
          <input id="login-code" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required/>
          {step !== 'totp' && <button className="member-text-button" type="button" disabled={busy} onClick={() => run(async () => {
            if (step === 'reset') await auth?.signIn?.create({identifier:email,strategy:'reset_password_email_code'});
            else await sendFactor();
            setMessage('驗證碼已重新寄送。');
          })}>重新寄送驗證碼</button>}
        </div>}
        {(step === 'login' || step === 'reset') && <div className="login-field">
          <label htmlFor="login-password">{step === 'reset' ? '新密碼' : '會員密碼'}</label>
          <div className="login-password">
            <input id="login-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={step === 'reset' ? 'new-password' : 'current-password'} placeholder="請輸入密碼" required/>
            <button type="button" aria-label={showPassword ? '隱藏密碼' : '顯示密碼'} onClick={() => setShowPassword(value => !value)}>
              {showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}
            </button>
          </div>
        </div>}
        {step === 'login' && <div className="login-options"><a href={`/forgot-password?next=${encodeURIComponent(next)}`}>忘記密碼？</a></div>}
        <p className="login-error login-status" role="status">{message}</p>
        <button className="button login-submit" type="submit" disabled={busy || !auth?.ready}>
          {busy ? '處理中…' : step === 'login' ? '登入會員' : codeStep ? '確認驗證碼' : '寄送驗證碼'}
        </button>
      </form>      <div className="login-account-links">
        <p>尚未成為會員？<a href={`/register/terms?next=${encodeURIComponent(next)}`}>立即註冊</a></p>
        <a href={`/resend-verification?next=${encodeURIComponent(next)}`}>重發會員認證信</a>
        {checkout && <a href="/cart" onClick={clearMemberNext}>返回購物車</a>}
      </div>
      <div className="login-providers" aria-labelledby="login-provider-title">
        <h3 id="login-provider-title">或使用其他帳號登入／註冊</h3>
        <div className="login-provider-buttons">
          {providers.map(({name,icon}) => {
            const label = `使用 ${name} 帳號登入`;
            return <button type="button" key={name} aria-label={label} title={label}
              disabled={!auth?.ready || busy} onClick={() => run(() => auth!.oauth(name, next))}>
              <img src={icon} alt="" width="48" height="48"/>
            </button>;
          })}
        </div>
      </div>
      <p className="login-legal">登入或註冊即表示您已閱讀本網站的<a href="/terms">服務條款</a>及<a href="/privacy">隱私權政策</a>。</p>
    </section>
    <aside className="login-help" aria-labelledby="login-help-title">
      <h2 id="login-help-title">需要協助嗎？</h2>
      <p>如有會員登入或帳號相關問題，歡迎聯絡我們。</p>
      <a href="/contact">聯絡我們</a>
    </aside>
  </>;
}



