import {normalisePhone} from '../public/customer-profile-validation.js';
import {fail,keys,text} from './core.mjs';
export const PREVIEW_PRODUCT_ID=21;
export const PREVIEW_PRICE_CENTS=5000;
export function validatePreviewInput(value){
 keys(value,['name','email','phone','communication','requirements']);
 const name=text(value.name,1,120),email=text(value.email,3,254).toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email))fail(400,'invalid_email');
 const phone=value.phone?normalisePhone(text(value.phone,6,64)):'';if(value.phone&&!phone)fail(400,'invalid_phone');
 const communication=value.communication||'email';
 if(!['online','callback','email','phone'].includes(communication))fail(400,'invalid_input');
 if(communication==='callback'&&!phone)fail(400,'phone_required_for_callback');
 const fields=['business','industry','description','website','style','references','additional'];
 const input=value.requirements||{};keys(input,fields);const requirements={};
 for(const field of fields){if(input[field])requirements[field]=text(input[field],1,field==='description'||field==='additional'?2000:1000);}
 return {name,email,phone,communication,requirements};
}
