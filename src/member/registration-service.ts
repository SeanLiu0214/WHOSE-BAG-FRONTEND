import {errorCode, justRegistered, useMember} from './MemberAuth';

export type RegistrationDetails = {name:string; email:string; phone:string; birthday:string; password:string; termsAcceptedAt:string};
export type RegistrationStatus =
  | {stage:'idle'|'signed-in'|'activate'}
  | {stage:'pending'; email:string; resendAt:number}
  | {stage:'complete'; signedIn:boolean; name:string};

const resendKey = 'whose-bag-email-resend-at';
function pending(email:string): Extract<RegistrationStatus,{stage:'pending'}> {
  return {stage:'pending', email, resendAt:Number(sessionStorage.getItem(resendKey)) || 0};
}
function sent() { sessionStorage.setItem(resendKey, String(Date.now() + 30000)); }

export function useRegistrationService() {
  const auth = useMember();
  if (!auth) return null;
  const {signUp, activateSignUp, user} = auth;
  const social = !!auth.isSignedIn || !!signUp?.verifications.externalAccount?.strategy;
  const verified = auth.email?.verification.status === 'verified';
  const pendingEmail = user?.emailAddresses.find(item => item.verification.status !== 'verified');
  const verifiedEmail = verified ? auth.email?.emailAddress :
    signUp?.verifications.emailAddress.status === 'verified' ? signUp.emailAddress : undefined;

  function status(): RegistrationStatus | 'loading' | 'unavailable' {
    if (!auth!.ready || (auth!.isSignedIn && !auth!.result)) return 'loading';
    const member = auth!.result?.member;
    if (member) return justRegistered(member.id) ? {stage:'complete',signedIn:true,name:member.name} : {stage:'signed-in'};
    if (auth!.result?.error && auth!.result.error !== 'email_unverified') return 'unavailable';
    // The member API already confirmed the primary email before returning member:null.
    const requestedVerification = Number(sessionStorage.getItem(resendKey));
    if (auth!.isSignedIn && auth!.result && !auth!.result.error &&
        (requestedVerification || location.pathname === '/register/verify')) return {stage:'activate'};
    if (location.pathname === '/register/verify') {
      if (signUp?.status === 'complete' && !auth!.isSignedIn) return 'loading';
    }
    if (requestedVerification && (pendingEmail || (!user && signUp?.emailAddress && signUp.status === 'missing_requirements'))) {
      return pending(pendingEmail?.emailAddress || signUp!.emailAddress!);
    }
    return {stage:'idle'};
  }

  async function start(details: RegistrationDetails) {
    try {
      sessionStorage.removeItem(resendKey);
      if (user && !verified) {
        const email = user.emailAddresses.find(item => item.emailAddress.toLowerCase() === details.email.toLowerCase())
          ?? await user.createEmailAddress({email:details.email});
        await email.prepareVerification({strategy:'email_code'});
        sent();
      } else if (!user && signUp) {
        if (social) {
          const result = await signUp.update({emailAddress:details.email});
          if (result.status === 'complete' && result.createdSessionId) {
            await activateSignUp?.({session:result.createdSessionId});
            return {ok:true} as const;
          }
        } else {
          await signUp.create({emailAddress:details.email,password:details.password});
        }
        await signUp.prepareEmailAddressVerification({strategy:'email_code'});
        sent();
      }
      return {ok:true} as const;
    } catch (error) {
      return {ok:false,error:errorCode(error) === 'form_identifier_exists' ? 'email_exists' : 'unavailable'} as const;
    }
  }

  return {
    status, social, verifiedEmail, name:user?.fullName || [signUp?.firstName,signUp?.lastName].filter(Boolean).join(' '),
    ready:auth.ready, start,
    async activate() {
      const member = await auth!.finishRegistration();
      sessionStorage.removeItem(resendKey);
      return member;
    },
    async cancel() { sessionStorage.removeItem(resendKey); },
    async resend(email:string) {
      const address = user?.emailAddresses.find(item => item.emailAddress === email);
      if (address) await address.prepareVerification({strategy:'email_code'});
      else if (signUp) await signUp.prepareEmailAddressVerification({strategy:'email_code'});
      else return {ok:false} as const;
      sent();
      return {ok:true,pending:pending(email)} as const;
    },
    async verify(code:string, email:string) {
      try {
        const address = user?.emailAddresses.find(item => item.emailAddress === email);
        if (address && user) {
          const verifiedAddress = await address.attemptVerification({code});
          if (verifiedAddress.verification.status !== 'verified') return {ok:false,error:'invalid_code'} as const;
          await user.update({primaryEmailAddressId:address.id});
          await user.reload();
        } else if (signUp && activateSignUp) {
          const result = await signUp.attemptEmailAddressVerification({code});
          if (result.status !== 'complete' || !result.createdSessionId) return {ok:false,error:'unavailable'} as const;
          await activateSignUp({session:result.createdSessionId});
        } else return {ok:false,error:'unavailable'} as const;
        return {ok:true} as const;
      } catch (error) {
        const code = errorCode(error);
        return {ok:false,error:code === 'form_code_incorrect' ? 'invalid_code' :
          code === 'verification_expired' ? 'expired_code' : 'unavailable'} as const;
      }
    },
  };
}
