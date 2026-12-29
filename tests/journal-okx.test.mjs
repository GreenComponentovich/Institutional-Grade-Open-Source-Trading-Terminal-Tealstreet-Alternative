import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {discoverJournalConnections} from '../public/journal-connections.mjs';
import {journalReader,journalProviderName} from '../public/journal-providers.mjs';
import {emptyJournal,journalChange} from '../public/journal-storage.mjs';
import {positionLifecycles} from '../public/journal-lifecycle.mjs';
import {assertNoAttribution} from '../lib/broker-policy.mjs';
const now=1700000000000,opts={start:now-86400000,end:now};
const demo={exchange:'okxdemo',apiKey:'fixture',apiSecret:'test-only',passphrase:'never-a-real-credential',name:'test'};
const contract={instId:'BTC-USDT-SWAP',ctType:'linear',ctVal:'0.01',settleCcy:'USDT',instCategory:'1'};
const position={instId:contract.instId,mgnMode:'cross',cTime:String(now-3000),uTime:String(now-500),type:'2',direction:'long',posSide:'net',posId:'19000000000000001',openAvgPx:'40100',closeAvgPx:'40200',closeTotalPos:'2',realizedPnl:'1.65',fee:'-0.25',fundingFee:'-0.10',lever:'20'};
const fills=['buy','sell'].map((side,i)=>({instId:contract.instId,side,posSide:'net',ordId:String(11+i),billId:String(21+i),tradeId:String(31+i),fillTime:String(now-3000+i*2500),fillPx:String(40100+100*i),fillSz:'2',fee:'-0.125'}));
function fixture(connection=demo,override=()=>undefined){
 const calls=[];
 const reader=journalReader(connection,{now:()=>now,wait:async()=>{},fetcher:async(input,{method,headers})=>{
  const url=new URL(input),route=url.pathname.slice('/api/v5/'.length);calls.push(url);
  assert.equal(method,'GET');assertNoAttribution(input,method);
  assert.equal(url.hostname,connection.exchange.includes('eu')?'eea.okx.com':'openapi.okx.com');
  assert.equal(headers['x-simulated-trading'],connection.exchange.endsWith('demo')?'1':undefined);
  if(/^(account|trade)/.test(route)){
   assert.equal(headers['OK-ACCESS-KEY'],demo.apiKey);assert.equal(headers['OK-ACCESS-PASSPHRASE'],demo.passphrase);
   assert.equal(headers['OK-ACCESS-SIGN'],createHmac('sha256',demo.apiSecret).update(new Date(now).toISOString()+'GET'+url.pathname+url.search).digest('base64'));
  }else assert.equal(headers['OK-ACCESS-KEY'],undefined);
  const data=override(route,url)??({'public/time':[{ts:String(now)}],'account/config':[{perm:'read'}],'public/instruments':[contract],
   'account/positions-history':[position,{...position,type:'1'}],'trade/fills-history':fills,'market/history-candles':[[now-1000,'40100','40300','40000','40200','5']]})[route];
  assert.ok(data,route);
  return Response.json({code:'0',data});
 }});
 return {reader,calls};
}
test('OKX separates live, EU and Demo identities, signs only private reads and persists no trading secrets',async()=>{
 const inputs=['okx','okxeu','okxdemo','okxeudemo'].map(exchange=>({...demo,exchange}));
 const rows=await discoverJournalConnections([...inputs,demo,{...demo,apiKey:'disabled',active:false}]);
 assert.equal(new Set(rows.map(r=>r.id)).size,4);assert.equal(rows.length,4);
 for(const c of inputs){
  const {reader}=fixture(c);assert.equal((await reader.verify()).readOnly,true);
  assert.equal(journalProviderName(c),c.exchange.includes('eu')?'OKX EU':'OKX');
  const connection=rows.find(r=>r.exchange===c.exchange.replace(/demo$/,'')&&r.environment===(c.exchange.endsWith('demo')?'demo':'mainnet'));
  const {id}=connection;
  let state=journalChange(emptyJournal(),{action:'connection',revision:0,id,connection});
  const result=await reader.sync(opts);
  assert.equal(result.trades.length,1);assert.equal(result.trades[0].net,1.65);assert.equal(result.trades[0].qty,.02);
  state=journalChange(state,{action:'sync',id,revision:1,...result});
  const saved=state.accounts[id],cycle=positionLifecycles(saved.trades,saved.executionData).completed[0];
  assert.deepEqual(cycle.executions.map(e=>e.action),['entry','exit']);
  assert.equal(cycle.fees,.25);assert.equal(cycle.openedAt,now-3000);
  assert.equal((await reader.candles(cycle))[0].close,40200);
  assert.ok(!JSON.stringify(state).includes(demo.passphrase));
  const again=await reader.sync({...opts,previous:saved.trades,previousExecutionData:saved.executionData});
  assert.equal(again.trades.length,1);assert.equal(again.executionData.fills.length,2);
  const restored=journalChange(state,{action:'restore',id,revision:2,backup:saved});
  assert.equal(restored.accounts[id].trades.length,1);
 }
});
test('OKX reader refuses write permissions on dedicated keys and refuses mixed environments',async()=>{
 const {reader}=fixture(demo,p=>p==='account/config'?[{perm:'read,trade'}]:undefined);
 await assert.rejects(reader.verify(undefined,{requireReadOnly:true}),/read-only/);
 assert.throws(()=>fixture({...demo,environment:'mainnet'}),/environment/);
 await assert.rejects(fixture({...demo,passphrase:''}).reader.verify(),/passphrase/);
});
test('OKX pages by time and bill ID, preserves inverse settlement and rejects a looping cursor',async()=>{
 const inverse={...contract,ctType:'inverse',instId:'BTC-USD-SWAP',ctVal:'100',settleCcy:'BTC'};
 const page=Array.from({length:100},(_,i)=>({...position,instId:inverse.instId,direction:'short',posId:String(i+1)}));
 const {reader,calls}=fixture(demo,(p,u)=>{
  if(p==='public/instruments')return [inverse];
  if(u.searchParams.has('after'))return [];
  if(p==='account/positions-history')return page;
  if(p==='trade/fills-history')return Array.from({length:100},(_,i)=>({...fills[0],instId:inverse.instId,billId:String(300-i)}));
 });
 const result=await reader.sync(opts);
 assert.deepEqual(calls.map(c=>c.searchParams.get('after')).filter(Boolean),[position.uTime,'201']);
 assert.equal(result.trades.length,100);assert.equal(result.trades[0].currency,'BTC');assert.equal(result.trades[0].side,'Short');
 assert.equal(result.trades[0].entryValue,200/40100);
 await assert.rejects(fixture(demo,p=>p==='account/positions-history'?page:undefined).reader.sync(opts),/paged safely/);
});
