import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {discoverJournalConnections} from '../public/journal-connections.mjs';
import {journalReader,journalProviderName} from '../public/journal-providers.mjs';
import {emptyJournal,journalChange} from '../public/journal-storage.mjs';
import {positionLifecycles} from '../public/journal-lifecycle.mjs';
import {assertNoAttribution} from '../lib/broker-policy.mjs';
const now=1700000000000,opts={start:now-86400000,end:now};
const demo={exchange:'blofin',apiKey:'fixture',apiSecret:'test-only',passphrase:'test-passphrase',testnet:true};
const pos={instId:'BTC-USDT',side:'sell',positionSide:'net',marginMode:'cross',createTime:now-3000,updateTime:now-500,positionId:'42',historyId:'101',closePositions:2,realizedPnl:'0.25',fee:'.01',openAveragePrice:40200,closeAveragePrice:40075};
const fills=['sell','buy'].map((side,i)=>({instId:pos.instId,tradeId:String(99+i),positionSide:'net',orderId:String(30+i),fillPrice:i?40075:40200,side,fillSize:2,ts:i?pos.updateTime:pos.createTime}));
function make(c=demo,{readOnly=1,rows=[pos],fillRows=fills}={}){
 const calls=[];
 const reader=journalReader(c,{now:()=>now,wait:async()=>{},fetcher:async(input,{method,headers,redirect})=>{
  const u=new URL(input),route=u.pathname.slice(8);calls.push(u);
  assert.equal(u.hostname,c.testnet?'demo-trading-openapi.blofin.com':'openapi.blofin.com');
  assert.equal(method,'GET');assert.equal(redirect,'error');assertNoAttribution(input,method);
  if(!route.startsWith('market/')){
   assert.equal(headers['ACCESS-PASSPHRASE'],demo.passphrase);
   assert.equal(headers['ACCESS-SIGN'],btoa(createHmac('sha256',demo.apiSecret).update(u.pathname+u.search+'GET'+now+headers['ACCESS-NONCE']).digest('hex')));
  }else assert.deepEqual(headers,{});
  const data=({'user/query-apikey':{readOnly},'market/instruments':[{instId:pos.instId,settleCurrency:'USDT',quoteCurrency:'USDT',contractType:'linear',instType:'SWAP',contractValue:'.001'}],
   'account/positions-history':u.searchParams.get('state')==='closed'?rows:[],'trade/fills-history':fillRows,
   'market/candles':[[now,40200,40200,40075,40075,1,0.001,40.075]]})[route];
  assert.ok(data);return {ok:true,json:async()=>({code:'0',data})};
 }});
 return {reader,calls};
}
test('BloFin Journal separates Demo and live identities, signs only private GETs and preserves exact executions and venue PnL',async()=>{
 const live={...demo,testnet:false},connections=await discoverJournalConnections([demo,live,{...demo,passphrase:''}]);
 assert.equal(connections.length,2);assert.notEqual(connections[0].id,connections[1].id);
 for(const c of [demo,live]){
  const connection=connections.find(r=>r.environment===(c.testnet?'demo':'mainnet'));
  assert.equal(journalProviderName(connection),'BloFin');
  const {id}=connection,{reader}=make(c);
  assert.ok((await reader.verify()).readOnly);
  const result=await reader.sync(opts);
  let state=journalChange(emptyJournal(),{action:'connection',revision:0,id,connection});
  state=journalChange(state,{action:'sync',id,revision:1,...result});
  const saved=state.accounts[id],cycle=positionLifecycles(saved.trades,saved.executionData).completed[0];
  assert.equal(cycle.qty,.002);assert.equal(cycle.side,'Short');assert.equal(cycle.net,.25);assert.equal(cycle.fees,.01);
  assert.deepEqual(cycle.executions.map(e=>e.action),['entry','exit']);
  assert.equal((await reader.candles(cycle))[0].close,40075);
  assert.ok(!JSON.stringify(state).includes(demo.passphrase));
  const again=await reader.sync({...opts,previous:saved.trades,previousExecutionData:saved.executionData});
  assert.equal(again.trades.length,1);assert.equal(again.executionData.fills.length,2);
  assert.equal(journalChange(state,{action:'restore',id,revision:2,backup:saved}).accounts[id].trades.length,1);
 }
});
test('BloFin rejects unsafe keys, inconsistent environments, malformed history and cursor loops',async()=>{
 assert.throws(()=>make({...demo,environment:'mainnet'}),/environment/);
 for(const readOnly of [0,null,'unknown'])await assert.rejects(make({...demo,source:'journal'},{readOnly}).reader.verify(),/read-only|permissions/);
 await assert.rejects(make({...demo,passphrase:''}).reader.verify(),/passphrase/);
 await assert.rejects(make().reader.sync({...opts,previousExecutionData:{exchange:'okx'}}),/provider/);
 await assert.rejects(make(demo,{rows:[{...pos,realizedPnl:''}]}).reader.sync(opts),/Incomplete/);
 await assert.rejects(make(demo,{rows:Array(100).fill(pos)}).reader.sync(opts),/paged/);
 await assert.rejects(make(demo,{fillRows:Array(100).fill(fills[0])}).reader.sync(opts),/paged/);
 const {trades}=await make(demo,{rows:[{...pos,state:'partially_closed'}]}).reader.sync(opts);
 assert.equal(trades.length,0);
});
