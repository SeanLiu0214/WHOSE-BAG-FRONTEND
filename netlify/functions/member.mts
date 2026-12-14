import {createClerkClient} from '@clerk/backend';
import {memberFavorites} from '../lib/favorites-store.mts';
import {readJson,object} from '../lib/request-input.mts';
import {ApiError} from '../lib/api-error.mts';
import postgres from 'postgres';
import {handleCheckout} from '../lib/checkout.mts';

let db: ReturnType<typeof postgres> | undefined;
const headers = {'Cache-Control': 'no-store'};
const json = (data: unknown, status = 200) => Response.json(data, {status, headers});

export default function member(request: Request) {
  return handleMember(request, process.env);
}

export async function handleMember(request: Request, env: NodeJS.ProcessEnv, local = false) {
  const origins = env.MEMBER_ALLOWED_ORIGINS?.split(',').map(origin => origin.trim()).filter(Boolean);
  const publishableKey = env.VITE_CLERK_PUBLISHABLE_KEY;
  if (!publishableKey || !env.CLERK_SECRET_KEY || !env.DATABASE_URL || !origins?.length) return json({error:'unconfigured'}, 503);
  const token = request.headers.get('authorization');
  if (!token?.startsWith('Bearer ')) return json({error:'unauthorized'}, 401);
  if (!['GET','POST','PATCH'].includes(request.method)) return json({error:'method'}, 405);
  if (request.method !== 'GET' && !origins.includes(request.headers.get('origin') ?? '')) return json({error:'origin'}, 403);

  const clerk = createClerkClient({secretKey:env.CLERK_SECRET_KEY,publishableKey});
  let stage = 'verify_token';
  try {
    const state = await clerk.authenticateRequest(new Request(request.url, {headers:{authorization:token}}),
      {authorizedParties:origins, acceptsToken:'session_token'});
    const auth = state.toAuth();
    if (!auth?.userId || !auth.sessionId) return json({error:'unauthorized'}, 401);
    stage = 'verify_session';
    const session = await clerk.sessions.getSession(auth.sessionId);
    if (session.status !== 'active' || session.userId !== auth.userId) return json({error:'unauthorized'}, 401);
    stage = 'get_user';
    const user = await clerk.users.getUser(auth.userId);
    if (user.banned || user.locked) return json({error:'forbidden'}, 403);
    const email = user.emailAddresses.find(address => address.id === user.primaryEmailAddressId && address.verification?.status === 'verified')?.emailAddress.toLowerCase();
    if (!email) return json({error:'email_unverified'}, 422);
    const providers = user.externalAccounts.filter(account => account.verification?.status === 'verified')
      .map(account => account.provider.replace(/^oauth_/, '')).filter(provider => ['google','line'].includes(provider));
    const lastLogin = user.lastSignInAt ? new Date(user.lastSignInAt) : null;
    stage = 'database';
    const loopback=local&&['localhost','127.0.0.1','[::1]'].includes(new URL(env.DATABASE_URL).hostname);
    const ssl = loopback?false:env.DATABASE_CA_CERT_BASE64 ? {ca:Buffer.from(env.DATABASE_CA_CERT_BASE64,'base64')} : 'verify-full';
    // The Supabase transaction pooler requires one in-flight query per connection.
    const sql = db ??= postgres(env.DATABASE_URL, {ssl, max:2, max_pipeline:1, prepare:false, connect_timeout:5, idle_timeout:20});
    const verifiedPhone = (phone: string | null) => !!phone && user.phoneNumbers.some(item =>
      item.phoneNumber === '+886' + phone.slice(1) && item.verification?.status === 'verified');
    const [current] = await sql`select * from whose_bag.members where clerk_user_id = ${auth.userId}`;
    if (current && current.status !== 'active') return json({error:'forbidden'}, 403);
    const action=new URL(request.url).searchParams.get('action');
    if(action?.startsWith('checkout-')){
      if(!current) return json({error:'forbidden'},403);
      return await handleCheckout(request,sql,{id:current.id,name:current.name,email,phone:current.phone},env,local);
    }
    if(action==='favorites'){
      if(!current) return json({error:'forbidden'},403);
      if(!['GET','POST'].includes(request.method))return json({error:'method'},405);
      const body=request.method==='POST'?object(await readJson(request)):null;
      const favorites=await memberFavorites(sql,current.id,body);
      return json({favorites});
    }
    let row = current;
    if (request.method === 'GET') {
      if (!current) return json({member:null});
      const phoneVerified = verifiedPhone(current.phone);
      if (current.email !== email || current.phone_verified !== phoneVerified ||
          JSON.stringify(current.providers) !== JSON.stringify(providers) ||
          +new Date(current.last_login_at ?? 0) !== +(lastLogin ?? 0)) {
        [row] = await sql`update whose_bag.members set email=${email}, providers=${providers}, email_verified=true,
          phone_verified=${phoneVerified}, last_login_at=${lastLogin} where clerk_user_id=${auth.userId}
          and status='active' returning *`;
      }
    } else {
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({error:'invalid_profile'}, 400);
      const raw = await request.text();
      if (raw.length > 4096) return json({error:'invalid_profile'}, 400);
      const data = await Promise.resolve().then(() => JSON.parse(raw)).catch(() => null);
      if (!data || typeof data !== 'object') return json({error:'invalid_profile'}, 400);
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      const phone = data.phone || null;
      const birthday = data.birthday || null;
      const gender = data.gender || null;
      const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit'}).format();
      const date = birthday && typeof birthday === 'string' ? new Date(birthday + 'T00:00:00Z') : null;
      if (!name || name.length > 50 || (phone && (typeof phone !== 'string' || !/^09[0-9]{8}$/.test(phone))) ||
          (birthday && (!date || !/^\d{4}-\d{2}-\d{2}$/.test(birthday) || !Number.isFinite(+date) ||
          date.toISOString().slice(0,10) !== birthday || birthday < '1900-01-01' || birthday > today)) ||
          (gender && !['female','male','other','undisclosed'].includes(gender))) return json({error:'invalid_profile'}, 400);
      if (request.method === 'POST') {
        if (typeof data.email !== 'string' || data.email.trim().toLowerCase() !== email) return json({error:'email_mismatch'}, 422);
        if (!env.MEMBER_TERMS_VERSION || !env.MEMBER_PRIVACY_VERSION) return json({error:'policies_unavailable'}, 503);
        if (data.termsAccepted !== true || data.privacyAccepted !== true ||
            data.termsVersion !== env.MEMBER_TERMS_VERSION || data.privacyVersion !== env.MEMBER_PRIVACY_VERSION)
          return json({error:'consent_required'}, 422);
        if (!current) {
          const source = providers.includes(data.source) ? data.source : providers[0] ?? 'email';
          [row] = await sql`insert into whose_bag.members
            (clerk_user_id,name,email,phone,birthday,gender,registration_source,providers,email_verified,phone_verified,
            terms_version,privacy_version,marketing_opt_in,last_login_at)
            values (${auth.userId},${name},${email},${phone},${birthday},${gender},${source},${providers},true,
            ${verifiedPhone(phone)},${env.MEMBER_TERMS_VERSION},${env.MEMBER_PRIVACY_VERSION},${data.marketing === true},${lastLogin})
            on conflict (clerk_user_id) do nothing returning *`;
          if (!row) [row] = await sql`select * from whose_bag.members where clerk_user_id=${auth.userId}`;
        }
      } else {
        if (!current) return json({error:'forbidden'}, 403);
        [row] = await sql`update whose_bag.members set name=${name}, phone=${phone}, gender=${gender},
          birthday=${birthday}, marketing_opt_in=${data.marketing === true}, phone_verified=${verifiedPhone(phone)}
          where clerk_user_id=${auth.userId} and status='active' returning *`;
      }
    }
    return row?.status === 'active' ? json({member:row}) : json({error:'forbidden'}, 403);
  } catch (error) {
    if(error instanceof ApiError)return json({error:error.code},error.status);
    if ((error as {code?:string})?.code === '23505') return json({error:'ownership_conflict'}, 409);
    if ((error as {status?:number})?.status === 404 || (error as {status?:number})?.status === 401) return json({error:'unauthorized'}, 401);
    const code = (error as {code?:unknown})?.code;
    console.error('Member API request failed', {stage, code:typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code) ? code : undefined});
    return json({error:'unavailable'}, 503);
  }
}






