// Server-only deployment boundary. Never infer production readiness from a key prefix.
export const PRODUCTION_PROJECT='qaydlwohoeumjxbsihcf';
export const STAGING_PROJECT='pzorzppbxgqespexuers';
const yes=value=>value==='true';
export function runtime(env){
 let origin;try{origin=new URL(env.APP_ORIGIN);if(origin.protocol!=='https:'||origin.origin!==env.APP_ORIGIN)throw Error();}catch{return null;}
 if(env.ENVIRONMENT==='staging'){
  if(!yes(env.STAGING_ADMIN_APPROVED)||['netbud.com.au','www.netbud.com.au'].includes(origin.hostname))return null;
  return {environment:'staging',origin,guests:yes(env.STAGING_GUEST_APPROVED),testOnly:true};
 }
 if(env.ENVIRONMENT!=='production'||!yes(env.PRODUCTION_ADMIN_APPROVED))return null;
 const hosts=['netbud.com.au','www.netbud.com.au','netbud-production.pages.dev'];
 if(!hosts.includes(origin.hostname)||env.SUPABASE_URL!==`https://${PRODUCTION_PROJECT}.supabase.co`||env.SUPABASE_PROJECT_REF!==PRODUCTION_PROJECT)return null;
 if(!env.SUPABASE_SERVICE_ROLE_KEY||!env.SUPABASE_PUBLISHABLE_KEY||typeof env.RATE_LIMIT_HMAC_SECRET!=='string'||env.RATE_LIMIT_HMAC_SECRET.length<32)return null;
 const prerequisites=['PRODUCTION_DATABASE_VERIFIED','PRODUCTION_AUTH_VERIFIED','RECOVERY_VERIFIED'];
 if(!prerequisites.every(name=>yes(env[name])))return null;
 const guests=yes(env.PRODUCTION_GUEST_APPROVED);
 if(guests&&(!['BUSINESS_CONFIGURATION_VERIFIED','TRANSACTIONAL_EMAIL_ENABLED','EMAIL_DOMAIN_VERIFIED','EMAIL_OWNER_APPROVED','EMAIL_DELIVERY_VERIFIED','TURNSTILE_VERIFIED'].every(name=>yes(env[name]))||!env.RESEND_API_KEY||!env.OTP_HMAC_SECRET||env.OTP_HMAC_SECRET.length<32||!/^[a-f0-9]{64}$/.test(env.OTP_TRANSPORT_KEY_HEX||'')||!env.TURNSTILE_SECRET_KEY||!env.TURNSTILE_SITE_KEY||env.TURNSTILE_HOSTNAME!==origin.hostname))return null;
 return {environment:'production',origin,guests,testOnly:false};
}
