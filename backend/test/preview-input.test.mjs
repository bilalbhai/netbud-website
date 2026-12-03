import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatePreviewInput} from '../src/preview-input.mjs';
test('preview accepts essential details without phone or questionnaire',()=>{
 assert.deepEqual(validatePreviewInput({name:'Example',email:'PERSON@example.test'}),{name:'Example',email:'person@example.test',phone:'',communication:'email',requirements:{}});
});
test('callback alone requires phone',()=>{
 assert.throws(()=>validatePreviewInput({name:'Example',email:'a@example.test',communication:'callback'}),/phone_required_for_callback/);
 assert.equal(validatePreviewInput({name:'Example',email:'a@example.test',phone:'0400000000',communication:'callback'}).communication,'callback');
});
test('browser cannot supply amount, privileged state or arbitrary requirement fields',()=>{
 for(const extra of [{amount_cents:1},{status:'paid'},{requirements:{order_id:'other'}}])assert.throws(()=>validatePreviewInput({name:'Example',email:'a@example.test',...extra}),/invalid_input/);
});
test('requirements remain optional and bounded',()=>{
 assert.equal(validatePreviewInput({name:'Example',email:'a@example.test',requirements:{business:'Example Studio'}}).requirements.business,'Example Studio');
 assert.throws(()=>validatePreviewInput({name:'Example',email:'a@example.test',requirements:{description:'x'.repeat(2001)}}),/invalid_input/);
});
