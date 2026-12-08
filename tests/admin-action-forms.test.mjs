import test from 'node:test';
import assert from 'node:assert/strict';
import {signAdminForm,verifyAdminForm,usdToCents,safeAdminPost,confirmForm} from '../src/admin-action-forms.mjs';
const req = (jwt='verified-session',origin='https://masonpalmer.co') => new Request('https://masonpalmer.co/admin/actions/confirm',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,'Origin':origin,'Content-Type':'application/x-www-form-urlencoded'}});
test('owner confirmation proofs bind the exact input, intended action, admin session, and expiry',async()=>{
 const now=Date.now(), data={action:'confirm',kind:'refund',cents:500};
 const proof=await signAdminForm(req(),data,now);
 assert.equal((await verifyAdminForm(req(),proof,'confirm',now)).cents,500);
 assert.equal(await verifyAdminForm(req(),proof,'prepare',now),null);
 assert.equal(await verifyAdminForm(req('other-session'),proof,'confirm',now),null);
 assert.equal(await verifyAdminForm(req(),proof,'confirm',now+601_000),null);
 assert.equal(await verifyAdminForm(req(),proof.replace(/^./,proof[0]==='A'?'B':'A'),'confirm',now),null);
 assert.match(confirmForm(proof,'Refund'),/type="checkbox".*required/);
});
test('same-origin form checks and exact cents',()=>{
 assert.ok(safeAdminPost(req(),'https://masonpalmer.co'));
 assert.equal(safeAdminPost(req('jwt','https://other.example'),'https://masonpalmer.co'),false);
 for (const x of ['0','1.001','5e1','-10','NaN']) assert.equal(usdToCents(x),null);
 assert.equal(usdToCents('123.05'),12305);
});
