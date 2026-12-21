'use strict';
const assert=require('node:assert/strict'),V=require('../src/core2.cjs');
async function check(){
 const first={owner:'任務',site:'甲乙',actions:{開始:'',收回:''}};
 const b=new V.Book();
 let turns=0,sent=[];
 const x=await V.work({book:b,first,policy:{memory:'none'},limit:2,call:async()=>{
  turns++;
  if(turns===1){
   b.owner=b.put('委託更新','owner','只收回',[],undefined,'purpose');
   return {操作:'開始',參數:''};
  }
  if(turns===2)b.menu({收回:'關閉'});
  return {操作:'收回',參數:''};
 },run:({op})=>{sent.push(op);return {from:'場地',text:'執行結果甲',stop:true}}});
 assert.equal(turns,3);assert.deepEqual(sent,['收回']);assert.equal(x.trace.filter(t=>t.superseded).length,2);
 const priv=b.put('不對外','來源','僅讀盤可見',[],['observer']);
 const prior={log:b.store,receipts:b.taken,grants:b.grants};
 const book=V.reopen(prior);
 assert.throws(()=>V.reopen({...prior,grants:undefined}));assert.throws(()=>V.reopen({...prior,grants:{}}));
 assert(!V.sharedHistory(book).some(t=>t.id===priv));
 const y=await V.work({book,first,policy:{memory:'index',peer:true,pair:true,forward:true,sourced:true},limit:1,
 brief:'自述',call:async(key,p,s)=>{
  if(s.方式){
   if(key.endsWith('-0'))return {方式:'調原件',原件編號或搜尋詞:'全部'};
   assert(p.includes('僅讀盤可見'));
   return {方式:'提出讀數',讀數:'不應轉送',原件編號或搜尋詞:'p1e1'};
  }
  assert(!p.includes('僅讀盤可見')&&!p.includes('不應轉送'));assert(p.includes('執行結果甲'));
  assert(JSON.parse(p.split('\n')[0]).materials.some(m=>m.text==='自述'&&m.id));
  return {操作:'開始',參數:''};
 },run:()=>({from:'場地',text:'完成',stop:true})});
 assert(y.trace.some(e=>e.unverified));assert.equal(y.reads.observer,1);
 const prev=V.reopen({log:book.store,receipts:book.taken,grants:book.grants});
 assert.deepEqual(prev.store,book.store);
 console.log('PASS. Changed command & menu before dispatch, private history across periods, shared source without sharing restricted reading, two-period restore.');
}
if(require.main===module)check().catch(e=>{console.error(e);process.exitCode=1});
