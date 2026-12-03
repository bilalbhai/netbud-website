// Shared public/server validation with full international numbering metadata.
import {parsePhoneNumberFromString,getCountries,getCountryCallingCode} from 'libphonenumber-js/max';
export function normalisePhone(raw,country='AU'){
 if(typeof raw!=='string'||raw.length>64||!/^[+\d\s().-]+$/.test(raw.trim()))return '';
 try{let value=raw.trim();if(value.startsWith('00'))value='+'+value.slice(2);const parsed=parsePhoneNumberFromString(value,country);return parsed?.isValid()?parsed.number:'';}catch{return '';}
}
export function phoneCountry(raw){try{return parsePhoneNumberFromString(raw)?.country||'AU';}catch{return 'AU';}}
export function countryOptions(){const names=new Intl.DisplayNames(['en'],{type:'region'});return getCountries().map(country=>({country,name:names.of(country)||country,code:getCountryCallingCode(country),flag:Array.from(country,c=>String.fromCodePoint(c.charCodeAt(0)+127397)).join('')})).sort((a,b)=>a.country==='AU'?-1:b.country==='AU'?1:a.name.localeCompare(b.name));}
export function validateCustomerProfile(input){
 const value={},errors={};
 for(const key of ['first_name','last_name']){
  value[key]=typeof input?.[key]==='string'?input[key].trim().replace(/\s+/gu,' '):'';
  if(!value[key]||value[key].length>80||!/[\p{L}]/u.test(value[key])||/[\u0000-\u001f<>]/u.test(value[key]))errors[key]=key==='first_name'?'Enter your first name.':'Enter your last name.';
 }
 value.email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
 if(value.email.length>254||! /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(value.email))errors.email='Enter a valid email address.';
 const phone=normalisePhone(input?.phone,input?.phone_country||'AU');
 if(!phone)errors.phone='Enter a valid phone number for your selected country.';
 value.phone=phone;
 return {value,errors,valid:!Object.keys(errors).length};
}
