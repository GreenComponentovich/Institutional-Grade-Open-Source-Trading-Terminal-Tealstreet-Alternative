import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {discoverJournalConnections} from '../public/journal-connections.mjs';
import {journalReader,journalProviderName} from '../public/journal-providers.mjs';
import {emptyJournal,journalChange} from '../public/journal-storage.mjs';
import {positionLifecycles} from '../public/journal-lifecycle.mjs';
import {assertNoAttribution} from '../lib/broker-policy.mjs';
const now=1710000000000,opts={start:now-86400000,end:now};
const demo={exchange:'bitget',apiKey:'fixture',apiSecret:'test-only',passphrase:'test-passphrase',testnet:true};
const base={symbol:'BTCUSDT',marginCoin:'USDT',marginMode:'crossed',positionId:'101',closeTotalPos:'0.002',netProfit:'0.24'};
const pos={...base,posSide:'short',openFeeTotal:'-0.004',closeFeeTotal:'-0.006',createdTime:now-3000,updatedTime:now-500,openPriceAvg:40200,closePriceAvg:40075};
const classic={...base,holdSide:'short',openFee:'-0.004',closeFee:'-0.006',ctime:now-3000,utime:now-500,openAvgPrice:40200,closeAvgPrice:40075};
function make(c=demo,{uta=true,readOnly=true,paginate=false,repeat=false,invalid=false}={}){
 const calls=[];
 const reader=journalReader(c,{now:()=>now,wait:async()=>{},fetcher:async(input,{method,headers,redirect})=>{
  const u=new URL(input),path=u.pathname;
  assert.equal(u.origin,'https://api.bitget.com');assert.equal(method,'GET');assert.equal(redirect,'error');
  assert.equal(headers.paptrading,c.testnet?'1':undefined);assertNoAttribution(input,method);
  assert.doesNotMatch(JSON.stringify(headers),/broker|channel-api-code/i);calls.push(u);
  if(path.includes('/market/')){assert.equal(headers['ACCESS-KEY'],undefined);return {ok:true,json:async()=>({code:'00000',data:[[now,40200,40200,40075,40075,1,40.075]]})};}
  assert.equal(headers['ACCESS-SIGN'],createHmac('sha256',c.apiSecret).update(now+'GET'+path+u.search).digest('base64'));
  if(path.endsWith('/settings')&&!uta)return {ok:false,json:async()=>({code:'40084'})};
  const fills=['sell','buy'].map((side,i)=>({symbol:base.symbol,orderId:String(90+i),side,tradeSide:i?'close':'open',
   ...(uta?{execId:String(100+i),execPrice:i?40075:40200,execQty:'.002',createdTime:i?pos.updatedTime:pos.createdTime}:
    {tradeId:String(100+i),price:i?40075:40200,baseVolume:'.002',cTime:i?classic.utime:classic.ctime})}));
  const cursor=u.searchParams.get('cursor');
  const data=path.endsWith('/settings')?{holdMode:'one_way_mode'}:path.endsWith('/info')?{permType:readOnly?'read_only':'read_write'}:
   path.endsWith('/history-position')?{list:[invalid?{...pos,netProfit:null}:uta?pos:classic],...paginate&&(!cursor||repeat)?{cursor:'101'}:{}}:
   path.endsWith('/fills')?{[uta?'list':'fillList']:fills}:null;
  assert.ok(data);return {ok:true,json:async()=>({code:'00000',data})};
 }});
 return {reader,calls};
}
test('Bitget Journal separates accounts and environments and reconciles Classic and Unified closed trades without double-counting costs',async()=>{
 const live={...demo,testnet:false},connections=await discoverJournalConnections([demo,live,{...demo,passphrase:''}]);
 assert.equal(connections.length,2);assert.notEqual(connections[0].id,connections[1].id);
 for(const c of [demo,live])for(const uta of [true,false]){
  const connection=connections.find(r=>r.environment===(c.testnet?'demo':'mainnet'));
  assert.equal(journalProviderName(connection),'Bitget');
  const {id}=connection,{reader,calls}=make(c,{uta,readOnly:false});
  const result=await reader.sync(opts);
  assert.ok(calls.some(u=>u.pathname===(uta?'/api/v3/position/history-position':'/api/v2/mix/position/history-position')));
  let state=journalChange(emptyJournal(),{action:'connection',revision:0,id,connection});
  state=journalChange(state,{action:'sync',id,revision:1,...result});
  const saved=state.accounts[id],cycle=positionLifecycles(saved.trades,saved.executionData).completed[0];
  assert.equal(cycle.qty,.002);assert.equal(cycle.side,'Short');assert.equal(cycle.net,.24);assert.equal(cycle.fees,.01);
  assert.deepEqual(cycle.executions.map(e=>e.action),['entry','exit']);
  assert.equal((await reader.candles(cycle))[0].close,40075);assert.ok(!JSON.stringify(state).includes(demo.passphrase));
  const again=await reader.sync({...opts,previous:saved.trades,previousExecutionData:saved.executionData});
  assert.equal(again.trades.length,1);assert.equal(again.executionData.fills.length,2);
 }
});
test('Bitget dedicated imports verify permissions, cap retention, split windows, and stop on malformed or repeating pages',async()=>{
 const dedicated={...demo,source:'journal'};
 await assert.rejects(make(dedicated,{readOnly:false}).reader.sync(opts),/read-only/);
 assert.throws(()=>make({...demo,environment:'mainnet'}),/environment/);
 const {reader,calls}=make(dedicated,{paginate:true});
 const r=await reader.sync({...opts,start:now-120*86400000});
 assert.equal(r.trades.length,1);assert.match(r.sync.executionWarning,/90 days/);
 assert.equal(calls.filter(u=>u.searchParams.has('cursor')).length,3);
 await assert.rejects(make(dedicated,{paginate:true,repeat:true}).reader.sync(opts),/paged/);
 await assert.rejects(make(dedicated,{invalid:true}).reader.sync(opts),/Incomplete/);
});
