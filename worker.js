import {DurableObject} from 'cloudflare:workers';
import {gameAuth,gameUser} from './auth.js';
import {games,daily,integer,value,step,arena} from './rules.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const wallet=(env,path,payload)=>env.BALAGAN_WALLET.fetch(new Request('https://wallet.internal/'+path,{method:'POST',body:JSON.stringify({game:env.GAME,...payload})}));
export default {
 async fetch(req,env){
  const url=new URL(req.url),path=url.pathname, game=env.GAME;
  if(path.startsWith('/auth/'))return await gameAuth(req,env,game)??json({},404);
  if(path==='/rules.js')return new Response('export const game = '+JSON.stringify(game),{headers:{'Content-Type':'text/javascript'}});
  if(path==='/api/session'&&req.method==='GET'){
   const user=await gameUser(req,env,game).catch(()=>null);
   return json({username:user?.username??null});
  }
  if(path==='/api/rounds'){const now=Date.now();return json({now,rounds:daily(game,now),tomorrow:daily(game,now+86400000)[0].opens});}
  if(path==='/api/round-ended'&&req.method==='GET'){
   const id=url.searchParams.get('round'),now=Date.now();
   const round=[...daily(game,now),...daily(game,now-86400000)].find(item=>item.id===id);
   if(!round)return json({error:'Unknown round.'},404);
   const stub=env.ROOMS.get(env.ROOMS.idFromName(id));
   return stub.fetch('https://internal/ended',{method:'POST',body:JSON.stringify({round})});
  }
  if(!path.startsWith('/api/'))return env.ASSETS.fetch(req);
  const operation=path.slice(5);
  if(!['state','join','leave','move'].includes(operation))return json({},404);
  if(req.method!==(operation==='state'?'GET':'POST'))return json({},405);
  if(req.method==='POST'&&req.headers.get('Origin')!==url.origin)return json({},403);
  const user=await gameUser(req,env,game).catch(()=>null);
  if(!user)return json({error:'Sign in with Balagan to play live.'},401);
  const id=url.searchParams.get('round'),now=Date.now();
  const round=[...daily(game,now),...daily(game,now-86400000)].find(r=>r.id===id);
  if(!round||now<round.opens||now>round.closes+86400000)return json({error:'This round is unavailable.'},404);
  const body=req.method==='POST'?await req.json().catch(()=>({})):{};
  const stub=env.ROOMS.get(env.ROOMS.idFromName(id));
  return stub.fetch('https://internal/'+operation,{method:'POST',body:JSON.stringify({user,round,body:body??{}})});
 }
};
export class Round extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);this.game=env.GAME;this.pair=this.game==='pair-us';this.db=ctx.storage.sql;
  this.db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, data TEXT NOT NULL)');
  this.db.exec('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, data TEXT NOT NULL, seen INTEGER NOT NULL, number INTEGER NOT NULL)');
  this.db.exec('CREATE INDEX IF NOT EXISTS presence ON players(seen)');
  this.db.exec('CREATE TABLE IF NOT EXISTS fees (id TEXT PRIMARY KEY, user TEXT NOT NULL, outcome TEXT NOT NULL)');
  this.db.exec('CREATE TABLE IF NOT EXISTS prizes (id TEXT PRIMARY KEY, amount INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0)');
 }
 read(key){const row=this.db.exec('SELECT data FROM meta WHERE key=?',key).toArray()[0];return row?JSON.parse(row.data):null;}
 save(key,data){this.db.exec('INSERT OR REPLACE INTO meta VALUES (?,?)',key,JSON.stringify(data));}
 person(id){const row=this.db.exec('SELECT data FROM players WHERE id=?',id).toArray()[0];return row?JSON.parse(row.data):null;}
 store(p){this.db.exec('INSERT OR REPLACE INTO players VALUES (?,?,?,?)',p.id,JSON.stringify(p),p.seen,p.number);}
 finish(won,total,last){
  if(this.read('result'))return;
  if(won){
   if(this.pair){
    for(const {id} of this.db.exec('SELECT id FROM players'))this.db.exec('INSERT INTO prizes(id,amount) VALUES (?,?)',id,last.includes(id)?25:10);
   }else{
    this.db.exec('INSERT INTO prizes(id,amount) SELECT id,CASE WHEN id=? THEN 15 ELSE 5 END FROM players',last[0]);
   }
  }
  this.save('result',{won,total,at:Date.now()});
 }
 advance(now,round,settings){
  if(this.read('result'))return;
  const expired=this.db.exec('DELETE FROM players WHERE seen<? RETURNING data',Math.min(now,round.closes)-(this.pair?45000:150000)).toArray();
  for(const {data} of expired)this.db.exec('DELETE FROM meta WHERE key=?','entry:'+JSON.parse(data).id);
  if(!this.pair){
   if(expired.length)this.save('weight',(this.read('weight')??0)-expired.reduce((n,p)=>n+JSON.parse(p.data).value,0));
   if(now>=round.closes)this.finish(false,this.read('weight')??0,[]);
   return;
  }
  const last=this.read('tick')??now-1000;
  if(now<round.closes&&now-last<650)return;
  const field=arena(this.read('courtSize')??0);
  const players=this.db.exec('SELECT data FROM players ORDER BY number').toArray().map(p=>JSON.parse(p.data));
  const byId=new Map(players.map(p=>[p.id,p]));
  let same=0,other=0;
  for(const p of players){
   if(p.partner&&!byId.has(p.partner))p.partner=null;
   if(p.partner&&p.id<p.partner){if(p.group===byId.get(p.partner).group)same++;else other++;}
  }
  if(now>=round.closes){this.finish(false,same+other,[]);return;}
  let final=[];
  for(let i=0;i<players.length;i++){
   const a=players[i];if(a.partner)continue;
   if(Math.hypot(a.tx-a.x,a.ty-a.y)<12){a.tx=integer(35,field.width-35);a.ty=integer(38,field.height-38);}
   for(let j=i+1;j<players.length;j++){
    const b=players[j],matched=a.group===b.group;
    if(b.partner||(matched?same>=settings.same:other>=settings.other)||Math.hypot(a.x-b.x,a.y-b.y)>49)continue;
    a.partner=b.id;b.partner=a.id;a.tx=a.x;a.ty=a.y;b.tx=a.x+29;b.ty=a.y;
    if(matched)same++;else other++;
    final=[a.id,b.id];break;
   }
  }
  for(const p of players){step(p,Math.min(2400,now-last)*.095);this.store(p);}
  this.save('tick',now);
  if(same+other===settings.same+settings.other)this.finish(true,same+other,final);
 }
 async alarm(){
  const round=this.read('round'), settings=this.read('settings');
  if(!round||!settings)return;
  this.ctx.storage.transactionSync(()=>this.advance(Date.now(),round,settings));
  const fees=this.db.exec('SELECT * FROM fees LIMIT 40').toArray();
  await Promise.all(fees.map(async fee=>{
   try{
    const response=await wallet(this.env,'pair-settle',{userId:fee.user,runId:fee.id,outcome:fee.outcome});
    if(response.ok)this.db.exec('DELETE FROM fees WHERE id=?',fee.id);
   }catch{}
  }));
  await this.pay(settings);
  const jobs=this.db.exec('SELECT id FROM fees UNION ALL SELECT id FROM prizes WHERE paid=0 LIMIT 1').toArray().length;
  if(jobs)await this.ctx.storage.setAlarm(Date.now()+5000);
  else if(!this.read('result'))await this.ctx.storage.setAlarm(round.closes);
 }
 async pay(settings){
  const pending=this.db.exec('SELECT id,amount FROM prizes WHERE paid=0 LIMIT 40').toArray();
  await Promise.all(pending.map(async row=>{
   try{
    const response=await wallet(this.env,'social-reward',{userId:row.id,runId:settings.receipt,amount:row.amount});
    if(response.ok)this.db.exec('UPDATE prizes SET paid=1 WHERE id=?',row.id);
   }catch{}
  }));
 }
 async fetch(req){
  const operation=new URL(req.url).pathname.slice(1);
  const payload=await req.json(), now=Date.now();
  if(operation==='ended')return json({ended:Boolean(this.read('result'))||now>=payload.round.closes});
  const {user,round,body}=payload, cfg=games[this.game];
  let settings=this.read('settings');
  if(!settings){
   settings=this.pair?{same:integer(0,1),other:integer(3,6)}:{target:integer(cfg.min,cfg.max)};
   settings.receipt=crypto.randomUUID();this.save('settings',settings);this.save('round',round);
  }
  this.ctx.storage.transactionSync(()=>this.advance(now,round,settings));
  const existing=this.person(user.id);
  let held;
  if(operation==='join'&&!existing&&!this.read('result')&&now<round.closes&&this.pair){
   if(now>round.closes-3000)return json({error:'This round is about to close.'},409);
   const key='entry:'+user.id;
   const receipt=this.read(key)??crypto.randomUUID();
   this.save(key,receipt);
   const entry=await wallet(this.env,'pair-hold',{userId:user.id,runId:receipt}).catch(()=>null);
   if(!entry?.ok)return json({error:entry?.status===402?'You need 5 Balagan tokens.':'Wallet unavailable. Try again.'},entry?.status===402?402:503);
   held=receipt;
  }
  const response=this.ctx.storage.transactionSync(()=>{
   this.advance(Date.now(),round,settings);
   let p=this.person(user.id);
   if(held&&!p)this.db.exec('INSERT OR IGNORE INTO fees VALUES (?,?,?)',held,user.id,this.read('result')?'released':'spent');
   if(operation==='join'&&!p&&!this.read('result')){
    const number=(this.read('sequence')??0)+1;
    this.save('sequence',number);
    const size=Math.max(this.read('courtSize')??0,this.db.exec('SELECT count(*) n FROM players').one().n+1);
    if(this.pair)this.save('courtSize',size);
    const field=arena(size);
    p={id:user.id,name:user.username,number,seen:Date.now(),group:body.group==='b'?'b':'a',value:value(this.game),x:integer(35,field.width-35),y:integer(38,field.height-38),partner:null,moved:0};
    p.tx=p.x;p.ty=p.y;this.store(p);
    this.db.exec('INSERT OR REPLACE INTO meta VALUES (?,?)','personal:'+user.id,JSON.stringify(p.value));
    if(!this.pair){
     const total=(this.read('weight')??0)+p.value;
     this.save('weight',total);
     if(total>=settings.target)this.finish(true,total,[p.id]);
    }
   }
   if(operation==='leave'&&p&&!this.read('result')){
    this.db.exec('DELETE FROM players WHERE id=?',p.id);
    this.db.exec('DELETE FROM meta WHERE key=?','entry:'+p.id);
    if(!this.pair)this.save('weight',(this.read('weight')??0)-p.value);
    p=null;
   }
   if(p&&!this.read('result')){
    p.seen=Date.now();
    if(operation==='move'&&this.pair&&p.partner&&Number.isFinite(body.x)&&Number.isFinite(body.y)){
     const other=this.person(p.partner);
     if(other&&p.seen-other.moved>=150){
      const field=arena(this.read('courtSize')??0);
      p.moved=p.seen;p.tx=Math.max(32,Math.min(field.width-55,body.x));p.ty=Math.max(35,Math.min(field.height-36,body.y));
      other.tx=p.tx+29;other.ty=p.ty;this.store(other);
     }
    }
    this.store(p);
   }
   return json(this.snapshot(user.id,round,settings,p));
  });
  const result=this.read('result');
  const alarm=await this.ctx.storage.getAlarm();
  if(result?.won||held){
   if(alarm===null||alarm>Date.now()+1000)await this.ctx.storage.setAlarm(Date.now()+1000);
  }else if(!result&&alarm===null)await this.ctx.storage.setAlarm(round.closes);
  return response;
 }
 snapshot(id,round,settings,p){
  const result=this.read('result');
  const count=this.db.exec('SELECT count(*) n FROM players').one().n;
  const extract=row=>{const x=JSON.parse(row.data);return {id:x.id,name:x.name,x:x.x,y:x.y,partner:x.partner,number:x.number};};
  const players=this.pair?this.db.exec('SELECT data FROM players ORDER BY number LIMIT 200').toArray().map(extract):
   this.db.exec('SELECT data FROM players ORDER BY number DESC LIMIT 15').toArray().reverse().map(extract);
  const mine=p?{id:p.id,partner:p.partner}:null;
  if(mine&&this.pair){
   const extra=[p,p.partner?this.person(p.partner):null];
   for(const player of extra)if(player&&!players.some(x=>x.id===player.id))players.push(extract({data:JSON.stringify(player)}));
  }
  let remaining=null;
  if(this.pair){
   const linked=this.db.exec("SELECT count(*) n FROM players WHERE json_extract(data,'$.partner') IN (SELECT id FROM players)").one().n/2;
   remaining=Math.ceil(settings.same+settings.other-linked);
  }
  const prize=result?this.db.exec('SELECT amount,paid FROM prizes WHERE id=?',id).toArray()[0]:null;
  return {now:Date.now(),closes:round.closes,mine,players,count,field:arena(this.read('courtSize')??count),remaining,result:result?{won:result.won,
   ...(this.pair?{pairs:result.total,elapsed:Math.max(0,result.at-round.opens)}:{target:settings.target,own:this.read('personal:'+id)}),
   amount:prize?.amount??0,credited:Boolean(prize?.paid)}:null};
 }
}
