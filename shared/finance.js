export const TYPES=['Income','Expense','Savings'];
export const ACCOUNT_TYPES=['Current account','Savings account','Cash','Other'];
export const ITEM_KINDS=['tx','rule','budget','goal','category','account','transfer','debt'];
export const PEOPLE=['Joint','Husband','Wife'];
export const MONTHS=Array.from({length:12},(_,i)=>new Date(2027,i,1).toLocaleString('en-GB',{month:'long'}));
export const DEFAULTS={Income:['Salary','Overtime','Business','Benefits','Gifts','Other'],Expense:['Rent / mortgage','Council tax','Utilities','Groceries','Transport / fuel','Car insurance / maintenance','Childcare / school','Visa / immigration','Giving / charity','Subscriptions','Eating out','Clothing','Health','Debt repayments','Entertainment','Family support','Other'],Savings:['Emergency fund','Holiday','Home deposit','Investments','Other']};
export const money=(n)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format((n||0)/100);
export const monthKey=(year,month)=>year+'-'+String(month).padStart(2,'0');
export const budgetKey=(year,month,category)=>JSON.stringify([year===2027?String(month).padStart(2,'0'):monthKey(year,month),category]);
export const parseBudgetKey=(key)=>{try{let [period,category]=JSON.parse(key);return {period:period.length===2?'2027-'+period:period,category}}catch{return {period:'',category:''}}};
export const validDate=(s)=>typeof s==='string'&&/^20\d\d-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export const toPence=(s)=>{if(typeof s==='string'&&!/^\d+(\.\d{1,2})?$/.test(s.trim()))throw Error('Enter an amount with at most two decimal places.');const n=Math.round(Number(s)*100);if(!Number.isSafeInteger(n)||n<0||n>100000000000)throw Error('Amount outside supported range.');return n};
const validText=(s,max=100)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=max&&!['__proto__','prototype','constructor'].includes(s);
const optionalId=(v)=>v===undefined||v===''||validText(v,100);
const signedAmount=n=>Number.isSafeInteger(n)&&Math.abs(n)<=100000000000;
export function signedPence(v){const s=String(v).trim();return s.startsWith('-')?-toPence(s.slice(1)):toPence(s)}
const validAmount=(n,zero=false)=>Number.isSafeInteger(n)&&n>=(zero?0:1)&&n<=100000000000;
export function validateItem(item){
  const {kind,item_key:k,value:v}=item||{};let ok=validText(k,350);
  if(kind==='tx'||kind==='rule')ok=ok&&v&&v.id===k&&validDate(v.date)&&TYPES.includes(v.type)&&PEOPLE.includes(v.owner)&&validText(v.category)&&validAmount(v.amount)&&typeof v.desc==='string'&&v.desc.length<=500&&optionalId(v.account)&&optionalId(v.destination)&&optionalId(v.debt)&&(!v.destination||(v.type==='Savings'&&v.account&&v.destination!==v.account))&&(!v.debt?(v.principal===undefined||v.principal===0):(v.type==='Expense'&&validAmount(v.principal,true)&&v.principal<=v.amount))&&(!v.endDate||(kind==='rule'&&validDate(v.endDate)&&v.endDate>=v.date))&&(v.paused===undefined||(kind==='rule'&&typeof v.paused==='boolean'));
  else if(kind==='budget'){const {period,category}=parseBudgetKey(k);ok=ok&&/^20\d\d-(0[1-9]|1[0-2])$/.test(period)&&validText(category)&&validAmount(v,true)}
  else if(kind==='goal')ok=ok&&validText(k)&&v&&validAmount(v.target)&&(!v.deadline||validDate(v.deadline));
  else if(kind==='category'){try{const [t,c]=JSON.parse(k);ok=ok&&TYPES.includes(t)&&validText(c)&&v===true}catch{ok=false}}
  else if(kind==='account')ok=ok&&validText(k,100)&&v&&v.id===k&&validText(v.name)&&ACCOUNT_TYPES.includes(v.type)&&validDate(v.date)&&signedAmount(v.opening);
  else if(kind==='transfer')ok=ok&&v&&v.id===k&&validDate(v.date)&&validText(v.from,100)&&validText(v.to,100)&&v.from!==v.to&&validAmount(v.amount)&&typeof v.desc==='string'&&v.desc.length<=500;
  else if(kind==='debt')ok=ok&&validText(k,100)&&v&&v.id===k&&validText(v.name)&&validDate(v.date)&&validAmount(v.opening)&&(!v.deadline||(validDate(v.deadline)&&v.deadline>=v.date));
  else ok=false;
  if(!ok)throw Error('Invalid '+(kind||'record')+' data. Check date, amount and required fields.');
  return {kind,item_key:k,value:v};
}
export function model(items=[]){
 const d={tx:[],rules:[],budget:[],goals:[],accounts:[],transfers:[],debts:[],categories:structuredClone(DEFAULTS)};
 for(const {kind,item_key:k,value:v} of items){if(kind==='tx')d.tx.push(v);if(kind==='rule')d.rules.push(v);if(kind==='account')d.accounts.push(v);if(kind==='transfer')d.transfers.push(v);if(kind==='debt')d.debts.push(v);if(kind==='budget')d.budget.push({key:k,...parseBudgetKey(k),limit:v});if(kind==='goal')d.goals.push({name:k,...v});if(kind==='category'){try{const [t,c]=JSON.parse(k);if(d.categories[t]&&!d.categories[t].includes(c))d.categories[t].push(c)}catch{}}}
 for(const t of [...d.tx,...d.rules])if(d.categories[t.type]&&!d.categories[t.type].includes(t.category))d.categories[t.type].push(t.category);
 for(const g of d.goals)if(!d.categories.Savings.includes(g.name))d.categories.Savings.push(g.name);
 return d;
}
export function totals(tx){const r={income:0,expense:0,savings:0,balance:0};for(const t of tx){if(t.type==='Income')r.income+=t.amount;else if(t.type==='Expense')r.expense+=t.amount;else if(t.type==='Savings')r.savings+=t.amount}r.balance=r.income-r.expense-r.savings;return r}
export function dueEntries(rules,tx,through){if(!validDate(through))throw Error('Invalid posting date.');const existing=new Set(tx.map(t=>t.id));const pending=[];for(const r of rules){if(r.paused||!validDate(r.date)||r.date>through)continue;let [y,m,day]=r.date.split('-').map(Number);while(y<=Number(through.slice(0,4))){let date=monthKey(y,m)+'-'+String(Math.min(day,new Date(Date.UTC(y,m,0)).getUTCDate())).padStart(2,'0');if(date>through||(r.endDate&&date>r.endDate))break;let id=r.id+'-'+date;if(!existing.has(id)){const {endDate,paused,...base}=r;pending.push({...base,id,date});existing.add(id)}m++;if(m===13){m=1;y++}}}return pending}
export function spending(tx){let p=new Map();for(const t of tx)if(t.type==='Expense')p.set(t.category,(p.get(t.category)||0)+t.amount);return [...p].map(([name,amount])=>({name,amount})).sort((a,b)=>b.amount-a.amount)}
export function legacyItems(d){if(!d||!Array.isArray(d.tx)||!d.cats||!d.goals||!d.budgets)throw Error('Not a recognised v2 backup.');const rows=[];const put=(kind,item_key,value)=>rows.push(validateItem({kind,item_key,value}));for(const t of d.tx)put('tx',t.id,t);for(const r of d.rules||[])put('rule',r.id,r);for(const [m,limits] of Object.entries(d.budgets))for(const [c,v] of Object.entries(limits))put('budget',JSON.stringify([m,c]),v);for(const [k,v] of Object.entries(d.goals))put('goal',k,{target:v,deadline:d.deadlines?.[k]||''});for(const [type,cats] of Object.entries(d.cats))for(const c of cats)put('category',JSON.stringify([type,c]),true);return rows}
export function accountBalance(a,tx,transfers,through='2099-12-31'){
 if(through<a.date)return 0;
 let value=a.opening;for(const t of tx){if(t.date<a.date||t.date>through)continue;if(t.account===a.id)value+=(t.type==='Income'?1:-1)*t.amount;if(t.type==='Savings'&&t.destination===a.id)value+=t.amount}
 for(const t of transfers){if(t.date<a.date||t.date>through)continue;if(t.from===a.id)value-=t.amount;if(t.to===a.id)value+=t.amount}return value;
}
export function debtBalance(d,tx,through='2099-12-31'){if(through<d.date)return {paid:0,remaining:0};const paid=tx.filter(t=>t.type==='Expense'&&t.debt===d.id&&t.date>=d.date&&t.date<=through).reduce((s,t)=>s+(t.principal||0),0);return {paid,remaining:d.opening-paid}}
export function checkLinks(row,all){
 const d=model(all),v=row.value;
 const account=(id,date)=>{if(!id)return;const a=d.accounts.find(x=>x.id===id);if(!a||date<a.date)throw Error('Select an existing account with an opening date on or before the transaction.');};
 if(row.kind==='tx'||row.kind==='rule'){account(v.account,v.date);account(v.destination,v.date);if(v.debt){const debt=d.debts.find(x=>x.id===v.debt);if(!debt||v.date<debt.date)throw Error('Select an existing debt with an opening date on or before the transaction.');}}
 if(row.kind==='transfer'){account(v.from,v.date);account(v.to,v.date);}
 if(row.kind==='account'){for(const x of [...d.tx,...d.rules])if((x.account===v.id||x.destination===v.id)&&x.date<v.date)throw Error('Opening date cannot follow linked entries.');for(const x of d.transfers)if((x.from===v.id||x.to===v.id)&&x.date<v.date)throw Error('Opening date cannot follow linked transfers.')}
 if(row.kind==='debt'){for(const x of [...d.tx,...d.rules])if(x.debt===v.id&&x.date<v.date)throw Error('Opening date cannot follow linked repayments.');}
}
export function mergeItems(old,rows){const m=new Map(old.map(x=>[JSON.stringify([x.kind,x.item_key]),x]));for(const x of rows)m.set(JSON.stringify([x.kind,x.item_key]),x);return [...m.values()]}
export function csvRows(tx,accounts=[],debts=[]){const cell=x=>'"'+String(x??'').replace(/^\s*[=+@-]/,m=>"'"+m).replaceAll('"','""')+'"';return ['Date,Type,Category,Person,Description,Amount GBP,Account,Savings destination,Debt,Principal GBP',...tx.map(t=>[t.date,t.type,t.category,t.owner,t.desc,(t.amount/100).toFixed(2),accounts.find(a=>a.id===t.account)?.name||'',accounts.find(a=>a.id===t.destination)?.name||'',debts.find(a=>a.id===t.debt)?.name||'',t.debt?((t.principal||0)/100).toFixed(2):''].map(cell).join(','))].join('\r\n')}
