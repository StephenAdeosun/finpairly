import {budgetKey} from '../../shared/finance.js';
const items=[];const put=(kind,item_key,value)=>items.push({kind,item_key,value});
const tx=(id,date,type,category,owner,amount,desc)=>put('tx',id,{id,date,type,category,owner,amount:Math.round(amount*100),desc});
for(let m=1;m<=6;m++){let mm=String(m).padStart(2,'0'),d='2027-'+mm+'-';let n=0;
 for(const [day,type,cat,who,amount,desc] of [
 ['01','Income','Salary','Husband',3100+m*35,'Monthly salary'],['01','Income','Salary','Wife',2260+m*18,'Monthly salary'],['02','Expense','Rent / mortgage','Joint',1250,'Monthly rent'],['03','Expense','Council tax','Joint',168,'Council tax'],['05','Expense','Utilities','Joint',182+m*4,'Energy and water'],['08','Expense','Groceries','Joint',360+m*19,'Supermarket'],['12','Expense','Transport / fuel','Husband',210+m*8,'Fuel and transport'],['14','Expense','Childcare / school','Joint',345,'Childcare'],['16','Expense','Subscriptions','Joint',65,'Subscriptions'],['18','Expense','Eating out','Joint',95+m*13,'Family meal'],['21','Expense','Giving / charity','Joint',180,'Giving'],['24','Savings','Emergency fund','Joint',350,'Emergency savings'],['25','Savings','Holiday','Joint',140,'Holiday fund']])tx('demo-'+m+'-'+n++,d+day,type,cat,who,amount,desc)}
for(let m=1;m<=12;m++)for(const [c,v] of [['Rent / mortgage',130000],['Groceries',50000],['Transport / fuel',30000],['Eating out',15000],['Utilities',25000]])put('budget',budgetKey(2027,m,c),v);
put('goal','Emergency fund',{target:500000,deadline:'2027-12-31'});put('goal','Holiday',{target:180000,deadline:'2027-08-31'});
put('account','demo-current',{id:'demo-current',name:'Joint current account',type:'Current account',date:'2027-01-01',opening:132000});
put('account','demo-savings',{id:'demo-savings',name:'Joint savings account',type:'Savings account',date:'2027-01-01',opening:84000});
for(const row of items)if(row.kind==='tx'){row.value.account='demo-current';if(row.value.type==='Savings')row.value.destination='demo-savings'}
put('debt','demo-car',{id:'demo-car',name:'Car finance',date:'2027-01-01',opening:780000,deadline:'2029-12-31'});
put('tx','demo-debt-payment',{id:'demo-debt-payment',date:'2027-01-28',type:'Expense',category:'Debt repayments',owner:'Joint',amount:28500,desc:'Car finance instalment',account:'demo-current',debt:'demo-car',principal:24000});
put('transfer','demo-transfer',{id:'demo-transfer',date:'2027-01-26',from:'demo-current',to:'demo-savings',amount:10000,desc:'Move to savings account'});
export const demoItems=()=>structuredClone(items);
