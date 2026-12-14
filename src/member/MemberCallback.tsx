import {useEffect, useRef, useState} from 'react';
import {savedNext, useMember} from './MemberAuth';
import {isCheckoutReturn, clearMemberNext, memberUnavailable} from './login-service';

export function MemberCallback({callback}: {callback:boolean}) {
  const auth = useMember();
  const started = useRef(false);
  const [error,setError] = useState(false);
  const loginUrl = () => '/login?oauth_error=1&next=' + encodeURIComponent(savedNext());
  useEffect(() => {
    if (!auth?.ready) return;
    if (callback) {
      if (started.current) return;
      started.current = true;
      if (new URLSearchParams(location.search).has('error')) {
        location.replace(loginUrl());
        return;
      }
      void auth.clerk.handleRedirectCallback({signInUrl:loginUrl(),signUpUrl:'/auth/continue', firstFactorUrl:'/auth/continue', secondFactorUrl:'/auth/continue',
        continueSignUpUrl:'/auth/continue',verifyEmailAddressUrl:'/auth/continue',signInFallbackRedirectUrl:'/auth/continue',
        signUpFallbackRedirectUrl:'/auth/continue'}).catch(() => location.replace(loginUrl()));
      return;
    }
    const next = savedNext();
    if (auth.isSignedIn && !auth.result) return;
    if (auth.result?.error && auth.result.error !== 'email_unverified') {
      setError(true);
      return;
    }
    if (auth.result?.member) location.replace(next);
    else if (auth.isSignedIn || auth.signUp?.status === 'missing_requirements') {
      location.replace('/register/terms?next=' + encodeURIComponent(next));
    } else if (['needs_first_factor','needs_second_factor','needs_client_trust'].includes(auth.signIn?.status ?? '')) {
      location.replace('/login?oauth_factor=1&next=' + encodeURIComponent(next));
    } else location.replace(loginUrl());
  }, [auth, callback]);
  const checkout = isCheckoutReturn(savedNext());
  return <div className="member-page container"><p role="status">{!auth ? '本機尚未設定會員登入服務。' :
    auth.sessionUnavailable || error && checkout ? memberUnavailable : error ? '目前無法確認會員資格。' : '正在確認登入狀態…'}</p>
    {error && <button className="button" onClick={() => {setError(false); auth?.reload();}}>重新確認</button>}
    <a className="text-link" href={loginUrl()}>返回會員登入</a>
    {checkout && <a className="text-link" href="/cart" onClick={clearMemberNext}>返回購物車</a>}
  </div>;
}


