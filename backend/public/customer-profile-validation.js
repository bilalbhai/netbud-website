// Shared public/server validation. This module contains no credentials or identities.
export function validateCustomerProfile(input){
 const value={},errors={};
 for(const key of ['first_name','last_name']){
  value[key]=typeof input?.[key]==='string'?input[key].trim().replace(/\s+/gu,' '):'';
  if(!value[key]||value[key].length>80||!/[\p{L}]/u.test(value[key])||/[\u0000-\u001f<>]/u.test(value[key]))errors[key]=key==='first_name'?'Enter your first name.':'Enter your last name.';
 }
 value.email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
 if(value.email.length>254||! /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(value.email))errors.email='Enter a valid email address.';
 const raw=typeof input?.phone==='string'?input.phone.trim():'';let phone=raw.replace(/[\s().-]/g,'');
 if(phone.startsWith('00'))phone='+'+phone.slice(2);
 if(/^0[23478]\d{8}$/.test(phone))phone='+61'+phone.slice(1);
 if(/^1[38]00\d{6}$/.test(phone))phone='+61'+phone;
 if(!/^[+\d\s().-]+$/.test(raw)||!/^\+[1-9]\d{7,14}$/.test(phone))errors.phone='Enter an Australian number (e.g. 0412 345 678) or an international number with +country code.';
 value.phone=phone;
 return {value,errors,valid:!Object.keys(errors).length};
}
