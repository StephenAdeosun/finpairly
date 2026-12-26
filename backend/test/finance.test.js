import test from 'node:test';
import assert from 'node:assert/strict';
import {money,toPence,validDate,validateItem,model,totals,dueEntries,budgetKey,parseBudgetKey,legacyItems,csvRows} from '../../shared/finance.js';
const tx=(id,date,type,amount,category='Other')=>({id,date,type,amount,category,owner:'Joint',desc:''});
test('money uses integer pence and rejects invalid input',()=>{assert.equal(toPence('19.99'),1999);assert.equal(toPence('0.01'),1);assert.throws(()=>toPence('1.001'));assert.throws(()=>toPence('-3'));assert.equal(money(1999),'£19.99')});
test('cash balance excludes savings transfers without counting them as expenses',()=>{assert.deepEqual(totals([tx('1','2027-01-01','Income',100000),tx('2','2027-01-01','Expense',33000),tx('3','2027-01-01','Savings',15000)]),{income:100000,expense:33000,savings:15000,balance:52000})});
test('validation rejects invalid dates, foreign record kinds, and negative amounts',()=>{assert(!validDate('2027-02-29'));assert(validDate('2028-02-29'));assert.throws(()=>validateItem({kind:'tx',item_key:'1',value:tx('1','2027-01-01','Income',-1)}));assert.throws(()=>validateItem({kind:'household',item_key:'abc',value:'bad'}));assert.throws(()=>validateItem({kind:'tx',item_key:'wrong',value:tx('1','2027-01-01','Income',1)}))});
test('monthly recurring clamping and deterministic duplicate protection',()=>{const r=tx('rule','2027-01-31','Expense',100);const entries=dueEntries([r],[],'2027-03-31');assert.deepEqual(entries.map(x=>x.date),['2027-01-31','2027-02-28','2027-03-31']);assert.equal(dueEntries([r],entries,'2027-03-31').length,0);assert.equal(dueEntries([r],entries,'2027-04-30')[0].date,'2027-04-30')});
test('legacy 2027 budgets remain editable without duplicate monthly keys',()=>{assert.equal(budgetKey(2027,1,'Food'),'["01","Food"]');assert.deepEqual(parseBudgetKey(budgetKey(2028,2,'Food')),{period:'2028-02',category:'Food'});const d=model(legacyItems({tx:[],cats:{Expense:['Food']},goals:{Emergency:100},budgets:{'01':{Food:500}}}));assert.equal(d.budget[0].period,'2027-01');assert.equal(d.goals[0].target,100);assert(d.categories.Expense.includes('Food'))});
test('CSV escapes quotes and formula-like descriptions',()=>{const s=csvRows([{...tx('1','2027-01-01','Expense',120),desc:'=1+1 "quote"'}]);assert(s.includes("'=1+1 \"\"quote\"\""));assert(s.includes('"1.20"'))});

import {accountBalance,debtBalance,checkLinks,mergeItems,signedPence} from '../../shared/finance.js';
import {invitationCodeFromUrl,invitationRedirectUrl} from '../../frontend/src/invitation-url.js';
test('invitation callback keeps a valid token in the configured query URL',()=>{
 const token='aabbccdd-1122-3344-5566-778899aabbcc';
 const redirect=invitationRedirectUrl(token,'https://finpairly.com');
 assert.equal(redirect,'https://finpairly.com/?invite='+token);
 assert.equal(invitationCodeFromUrl(new URL(redirect)),token);
 assert.equal(invitationCodeFromUrl(new URL('https://finpairly.com/?invite=not-a-token')),'');
 assert.equal(invitationCodeFromUrl(new URL('https://finpairly.com/invite/'+token)),token);
 assert.equal(invitationCodeFromUrl(new URL('https://finpairly.com/invite/not-a-token')),'');
});
test('account balance tracks linked income, spending, savings and internal transfers without double counting',()=>{
 const a={id:'a',date:'2027-01-01',opening:10000},b={id:'b',date:'2027-01-01',opening:500};
 const entries=[{...tx('i','2027-01-01','Income',20000),account:'a'},{...tx('e','2027-01-02','Expense',4000),account:'a'},{...tx('s','2027-01-03','Savings',3000),account:'a',destination:'b'},{...tx('x','2026-12-31','Income',500),account:'a'},{...tx('y','2027-02-01','Expense',1000),account:'a'}];
 const transfers=[{id:'t',date:'2027-01-04',from:'a',to:'b',amount:2000}];
 assert.equal(accountBalance(a,entries,transfers,'2027-01-31'),21000);assert.equal(accountBalance(b,entries,transfers,'2027-01-31'),5500);
 assert.equal(accountBalance(a,entries,transfers,'2026-12-31'),0);assert.equal(signedPence('-50.25'),-5025);
});
test('debt principal excludes interest, and filters by opening and reporting dates',()=>{
 const d={id:'d',opening:100000,date:'2027-01-01'},t={...tx('payment','2027-01-02','Expense',15000),debt:'d',principal:12000};
 assert.deepEqual(debtBalance(d,[t],'2027-01-31'),{paid:12000,remaining:88000});
 assert.throws(()=>validateItem({kind:'tx',item_key:t.id,value:{...t,principal:15001}}));assert.equal(totals([t]).expense,15000);
});
test('new record validation and linked-record validation guard missing references and prior opening dates',()=>{
 const a={kind:'account',item_key:'a',value:{id:'a',name:'Current',type:'Current account',date:'2027-01-01',opening:-1000}};
 const b={kind:'account',item_key:'b',value:{...a.value,id:'b',name:'Savings'}};
 const t={kind:'transfer',item_key:'t',value:{id:'t',from:'a',to:'b',date:'2027-01-02',amount:100,desc:''}};
 assert.deepEqual(validateItem(a),a);assert.deepEqual(validateItem(t),t);
 assert.throws(()=>validateItem({...t,value:{...t.value,to:'a'}}));
 assert.throws(()=>checkLinks(t,[a]));assert.doesNotThrow(()=>checkLinks(t,[a,b,t]));
 assert.throws(()=>checkLinks({...a,value:{...a.value,date:'2027-01-03'}},[a,b,t]));
 assert.equal(mergeItems([a],[b,t]).length,3);
});
test('recurring templates pause or end without copying template-only fields into posted records',()=>{
 const r={...tx('rule','2027-01-31','Expense',100),endDate:'2027-02-28',paused:false};
 const entries=dueEntries([r],[],'2027-04-30');assert.equal(entries.length,2);
 assert.equal(entries[0].paused,undefined);assert.equal(entries[0].endDate,undefined);
 assert.equal(dueEntries([{...r,paused:true}],[],'2027-04-30').length,0);
 assert.doesNotThrow(()=>validateItem({kind:'tx',item_key:entries[0].id,value:entries[0]}));
});
