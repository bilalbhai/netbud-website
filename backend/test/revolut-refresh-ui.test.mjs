// Retirement regression; detailed Stripe refresh behaviour is tested in stripe-frontend.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('retired provider refresh and misleading reconciliation confirmation are absent from active UI',async()=>{
 const source=await readFile(new URL('../public/sandbox-payments.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/\/api\/admin\/revolut\/|Canonical Sandbox status checked|Refresh provider status/);
 assert.match(source,/\/api\/admin\/stripe\//);
 assert.match(source,/api\('status'/);
 assert.match(source,/Recorded Stripe status/);
});
