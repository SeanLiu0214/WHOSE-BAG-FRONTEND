import {ClerkProvider, useAuth, useClerk, useUser} from '@clerk/react';
import {isPages} from '../deployment';
import {useSignIn, useSignUp} from '@clerk/react/legacy';
import {createContext, useCallback, useContext, useEffect, useState, type ReactNode} from 'react';
import {checkoutAuthHref, clearMemberNext, saveMemberNext, takeMemberNext} from './login-service';

export const draftKey = 'whose-bag-registration-v1';
const completionKey = 'whose-bag-registration-completed';
export const privacyText = Object.values(import.meta.glob<string>('./PrivacyPolicy.md', {query:'?raw', import:'default', eager:true}))[0]?.trim();
const termsVersion = import.meta.env.VITE_MEMBER_TERMS_VERSION;
const privacyVersion = import.meta.env.VITE_MEMBER_PRIVACY_VERSION;
export const canRegister = Boolean(privacyText && termsVersion && privacyVersion);

export type Member = {
  id:string; name:string; email:string; phone:string|null; birthday:string|null; gender:string|null;
  marketing_opt_in:boolean; providers:string[]; email_verified:boolean; phone_verified:boolean;
};
export type Provider = 'Google'|'LINE';
const strategies = {Google:'oauth_google', LINE:'oauth_line'} as const;
export const errorCode = (error: unknown) => (error as {errors?:{code:string}[]})?.errors?.[0]?.code;

function useClerkMember() {
  const clerk = useClerk();
  const {isLoaded, isSignedIn, getToken, sessionId} = useAuth();
  const {user} = useUser();
  const {signIn, setActive:activateSignIn} = useSignIn();
  const {signUp, setActive:activateSignUp} = useSignUp();
  const [result, setResult] = useState<{sessionId:string; member:Member|null; error?:string}>();
  const [generation, reload] = useState(0);
  const [signingOut,setSigningOut] = useState(false);
  const [startupTimeout,setStartupTimeout] = useState(false);
  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setStartupTimeout(true),10000);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  const api = useCallback(async (method = 'GET', body?: object, signal?:AbortSignal) => {
    async function request() {
      signal?.throwIfAborted();
      const token = await getToken();
      if (!token) throw new Error('unauthorized');
      const timeout = AbortSignal.timeout(12000);
      return fetch('/.netlify/functions/member', {
        method, signal:signal ? AbortSignal.any([signal,timeout]) : timeout, cache:'no-store',
        headers:{Authorization:'Bearer ' + token, ...(body && {'Content-Type':'application/json'})},
        body:body ? JSON.stringify(body) : undefined});
    }
    let response = await request().catch(error => {
      if (method === 'GET' && !signal?.aborted &&
        (error instanceof TypeError || error instanceof DOMException && error.name === 'TimeoutError')) return null;
      throw error;
    });
    if (method === 'GET' && (!response || [502,503,504].includes(response.status))) {
      await response?.body?.cancel();
      response = await request();
    }
    if (!response) throw new Error('unavailable');
    if (response.status === 401) throw new Error('unauthorized');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data.member as Member|null;
  }, [getToken]);
  const favoritesApi=useCallback(async (change?:{id:string;saved:boolean})=>{
    const token=await getToken();
    if(!token)throw new Error('unauthorized');
    const result=await fetch('/.netlify/functions/member?action=favorites',{cache:'no-store',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+token,...(change?{'Content-Type':'application/json'}:{})},
      ...(change?{method:'POST',body:JSON.stringify(change)}:{})});
    if(!result.ok)throw new Error('favorites_unavailable');
    return (await result.json()).favorites as string[];
  },[getToken]);
  const verifyMember = useCallback((signal?:AbortSignal) => api('GET', undefined, signal), [api]);

  const email = user?.primaryEmailAddress;
  const providerState = user?.externalAccounts.map(account => account.id + ':' + account.verification?.status).join(',');
  useEffect(() => {
    if (!sessionId || !isSignedIn) return;
    const controller = new AbortController();
    void api('GET', undefined, controller.signal).then(member => {
      if (!controller.signal.aborted) setResult({sessionId, member});
    }).catch(error => {
      if (!controller.signal.aborted) setResult({sessionId, member:null, error:error.message});
    });
    return () => controller.abort();
  }, [api, isSignedIn, sessionId, email?.id, email?.verification.status, providerState, generation]);

  async function oauth(provider: Provider, next: string) {
    if (!signIn) return;
    saveMemberNext(next);
    sessionStorage.removeItem(draftKey);
    sessionStorage.removeItem(completionKey);
    await signIn.authenticateWithRedirect({strategy:strategies[provider], redirectUrl:'/auth/callback', redirectUrlComplete:'/auth/continue'});
  }

  async function finishRegistration() {
    if (!canRegister) throw new Error('policies_unavailable');
    const draft = JSON.parse(sessionStorage.getItem(draftKey) || '{}');
    if (draft.termsVersion !== termsVersion || draft.privacyVersion !== privacyVersion) throw new Error('consent_required');
    const member = await api('POST', {...draft.profile, termsAccepted:!!draft.termsAcceptedAt,
      privacyAccepted:!!draft.termsAcceptedAt, termsVersion, privacyVersion});
    if (!member) throw new Error('unavailable');
    sessionStorage.setItem(completionKey, member.id);
    sessionStorage.removeItem(draftKey);
    if (sessionId) setResult({sessionId, member});
    return member;
  }

  async function logout(expiredCheckout = false,next?:string) {
    setSigningOut(true);
    sessionStorage.removeItem(draftKey);
    sessionStorage.removeItem(completionKey);
    clearMemberNext();
    try {
      await clerk.signOut({redirectUrl:expiredCheckout ? checkoutAuthHref('/login',true,next) : '/login'});
    } catch (error) {
      setSigningOut(false);
      throw error;
    }
  }

  return {clerk, ready:isLoaded && Boolean(signIn && signUp), sessionReady:isLoaded, sessionUnavailable:!isLoaded && startupTimeout, isSignedIn, signingOut, sessionId, signIn, signUp, activateSignIn, activateSignUp,
    user, email, result: isSignedIn && result?.sessionId === sessionId ? result : undefined, oauth, saveNext:saveMemberNext, logout, finishRegistration, verifyMember,favoritesApi,getToken,
    update:async (data:object) => {
      const member = await api('PATCH', data);
      if (sessionId) setResult({sessionId, member});
    }, reload:() => {
      setResult(undefined);
      reload(n => n + 1);
    }};
}
const MemberContext = createContext<ReturnType<typeof useClerkMember>|null>(null);
export const useMember = () => useContext(MemberContext);
function MemberSession({children}:{children:ReactNode}) {
  const member = useClerkMember();
  return <MemberContext.Provider value={member}>{children}</MemberContext.Provider>;
}
export function MemberProvider({children}:{children:ReactNode}) {
  const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  if (isPages || !key) return children;
  return <ClerkProvider publishableKey={key} signInUrl="/login" signUpUrl="/register/terms">
    <MemberSession>{children}</MemberSession>
  </ClerkProvider>;
}
export const savedNext = takeMemberNext;
export const justRegistered = (id:string) => sessionStorage.getItem(completionKey) === id;
export const policyVersions = {termsVersion, privacyVersion};

