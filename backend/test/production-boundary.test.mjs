import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runtime,PRODUCTION_PROJECT} from '../src/environment.mjs';
import {database,order} from './database.mjs';
const env={ENVIRONMENT:'production',APP_ORIGIN:'https://netbud.com.au',SUPABASE_URL:`https://${PRODUCTION_PROJECT}.supabase.co`,SUPABASE_PROJECT_REF:PRODUCTION_PROJECT,SUPABASE_SERVICE_ROLE_KEY:'synthetic-server-only',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',RATE_LIMIT_HMAC_SECRET:'x'.repeat(32),PRODUCTION_ADMIN_APPROVED:'true',PRODUCTION_DATABASE_VERIFIED:'true',PRODUCTION_AUTH_VERIFIED:'true',RECOVERY_VERIFIED:'true'};
test('production requires exact host, project identity, server credentials and verified prerequisites',()=>{
 assert.equal(runtime(env).testOnly,false);
 for(const changes of [{APP_ORIGIN:'https://evil.example'},{APP_ORIGIN:'https://netbud.com.au/path'},{APP_ORIGIN:'http://netbud.com.au'},{SUPABASE_PROJECT_REF:'pzorzppbxgqespexuers'},{SUPABASE_URL:'https://pzorzppbxgqespexuers.supabase.co'},{PRODUCTION_AUTH_VERIFIED:'false'},{RECOVERY_VERIFIED:'false'},{SUPABASE_SERVICE_ROLE_KEY:''},{RATE_LIMIT_HMAC_SECRET:'short'},{PRODUCTION_ADMIN_APPROVED:'true '}])assert.equal(runtime({...env,...changes}),null);
});
test('guest activation requires verified delivery, bot protection, business configuration and encryption',()=>{
 const guests={...env,PRODUCTION_GUEST_APPROVED:'true',BUSINESS_CONFIGURATION_VERIFIED:'true',TRANSACTIONAL_EMAIL_ENABLED:'true',EMAIL_DOMAIN_VERIFIED:'true',EMAIL_OWNER_APPROVED:'true',EMAIL_DELIVERY_VERIFIED:'true',TURNSTILE_VERIFIED:'true',RESEND_API_KEY:'synthetic',OTP_HMAC_SECRET:'x'.repeat(32),OTP_TRANSPORT_KEY_HEX:'ab'.repeat(32),TURNSTILE_SITE_KEY:'synthetic',TURNSTILE_SECRET_KEY:'synthetic',TURNSTILE_HOSTNAME:'netbud.com.au'};
 assert.equal(runtime(guests).guests,true);
 for(const key of ['BUSINESS_CONFIGURATION_VERIFIED','EMAIL_DELIVERY_VERIFIED','TURNSTILE_VERIFIED','RESEND_API_KEY','OTP_HMAC_SECRET','OTP_TRANSPORT_KEY_HEX','TURNSTILE_SECRET_KEY'])assert.equal(runtime({...guests,[key]:''}),null,key);
 assert.equal(runtime({...guests,TURNSTILE_HOSTNAME:'netbud-staging.pages.dev'}),null);
});
test('production migration defaults closed, denies browser access, preserves server pricing and idempotency',async()=>{
 const {db,repo}=await database();try{
  await db.exec(await readFile(new URL('../review/021_production_boundary.sql',import.meta.url),'utf8'));
  await assert.rejects(repo.rpc('netbud_create',{p_body:order('customer@example.invalid'),p_key:crypto.randomUUID(),p_hash:'synthetic'}));
  assert.equal((await db.query('select count(*)::int n from netbud.orders')).rows[0].n,0);
  assert.equal((await db.query("select has_table_privilege('anon','netbud.production_readiness','select') ok")).rows[0].ok,false);
  await assert.rejects(db.exec('update netbud.production_readiness set intake_enabled=true'));
  await db.exec('rollback');
  // Local fixture activation only: no customer or financial data is written to hosted production.
  await db.exec("update netbud.production_readiness set email_verified=true,bot_verified=true,recovery_verified=true,business_verified=true,intake_enabled=true;update netbud.products set tax_class='taxable'");
  const body=order('customer@example.invalid'),key=crypto.randomUUID();
  const first=await repo.rpc('netbud_create',{p_body:body,p_key:key,p_hash:'synthetic'});
  const again=await repo.rpc('netbud_create',{p_body:body,p_key:key,p_hash:'synthetic'});
  assert.equal(first.id,again.id);assert.equal(first.total_cents,3900);assert.equal(again.replayed,true);
  assert.equal((await db.query('select test_only from netbud.orders where id=$1',[first.id])).rows[0].test_only,false);
  await assert.rejects(repo.rpc('netbud_create',{p_body:order(),p_key:crypto.randomUUID(),p_hash:'synthetic'}));
 }finally{await db.close();}
});
