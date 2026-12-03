import {test} from 'node:test';
import assert from 'node:assert/strict';
import {progress,safeLink} from '../public/customer-dashboard.js';
test('service and physical progress follows recorded work, not payment or a redirect',()=>{
 const base={status:'received',delivery:'shipping',items:[{production_status:'pending'}],shipments:[]};
 assert.equal(progress({...base,payment_summary:{state:'paid'}}).index,0);
 assert.equal(progress({...base,status:'accepted'}).index,1);
 assert.equal(progress({...base,items:[{production_status:'processing'}]}).index,2);
 assert.equal(progress({...base,items:[{production_status:'ready'}]}).index,3);
 assert.equal(progress({...base,shipments:[{status:'shipped'}]}).index,4);
 assert.equal(progress({...base,status:'completed'}).index,5);
 assert.equal(progress({...base,status:'rejected'}).stopped,true);
 assert.equal(progress({...base,delivery:'none',status:'completed'}).steps.at(-1),'Completed');
 assert.equal(progress({...base,homepage_preview:{stage:'homepage_preview_ready'}}).index,3);
 assert.equal(progress({...base,homepage_preview:{stage:'awaiting_payment'}}).index,-1);
 assert.equal(progress({...base,homepage_preview:{stage:'unrecognised'}}).index,-1);
});
test('preview and document links reject executable URLs, credentials, ports and malformed destinations',()=>{
 for(const url of ['javascript:alert(1)','data:text/html,bad','http://example.test','https://user:secret@example.test','https://example.test:8080','not a URL'])assert.equal(safeLink(url),null);
 assert.equal(safeLink('https://preview.example.test/approved'), 'https://preview.example.test/approved');
});
