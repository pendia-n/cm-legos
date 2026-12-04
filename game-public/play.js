import {game} from '/rules.js';
import {games,integer,value,step,arena} from '/game.js';
import {render} from '/scene.js';

const config=games[game], pair=game==='pair-us';
const $=id=>document.getElementById(id);
let mode='', state, active, timer, started, target, demoTotal, nextBot, group='a', ending=false, generation=0;
let camera={zoom:1,follow:false}, unproject;
const figures=new Map();
document.title=config.name+' · Balagan';
$('brand').textContent=$('name').textContent=config.name;
$('about').textContent=config.text;
$('rules').textContent=pair
 ? '5 tokens to join or return. The room wins together. Players still inside earn 10 tokens, and the last pair earns 25 each.'
 : 'Free to join. Stay until the stack wins to earn 5 tokens. The player who crosses the target earns 15.';
$('tip').textContent=pair?'Unmatched players wander on their own. After pairing, tap the court to move together.':'Keep the tab open to stay in the stack. Leaving or reloading removes your figure.';
if(pair){
 const picker=document.createElement('select');picker.id='group';picker.setAttribute('aria-label','Private matching profile');
 for(const [v,label] of [['a','Male'],['b','Female']])picker.add(new Option(label,v));
 picker.addEventListener('change',()=>{group=picker.value;});
 const caption=document.createElement('label');caption.textContent='Private matching profile ';caption.append(picker);$('tip').after(caption);
}

const sample=Array.from({length:12},(_,i)=>({id:'cover'+i,x:110+i%4*125,y:65+Math.floor(i/4)*94,partner:'cover'+(i^1)}));
const sampleView={players:sample,count:sample.length};
if(!pair)sampleView.players=sample.slice(0,game==='height-lego'?13:10).map(p=>({...p,name:''}));
render($('cover'),sampleView,game);
$('camera').hidden=false;
new ResizeObserver(()=>render($('cover'),sampleView,game)).observe($('cover'));
function animate(){
 if(mode&&state){
  const present=new Set(state.players.map(p=>p.id));
  for(const id of figures.keys())if(!present.has(id))figures.delete(id);
  const players=state.players.map(p=>{
   const pos=figures.get(p.id)??{x:p.x,y:p.y};
   pos.x+=(p.x-pos.x)*.16;pos.y+=(p.y-pos.y)*.16;
   figures.set(p.id,pos);
   return {...p,...pos};
  });
  unproject=render($('court'),{...state,players},game,camera);
 }
 requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
$('zoom-out').onclick=()=>{
 camera={zoom:camera.follow?1:Math.max(.55,camera.zoom-.22),follow:false};
 $('court').setAttribute('aria-label','Pair Us court overview');
};
$('find-me').onclick=()=>{
 if(!state?.mine)return;
 const field=state.field??arena(state.count);
 camera={zoom:Math.max(1.6,field.width/410),follow:true};
 $('court').setAttribute('aria-label','Pair Us court centered on your avatar');
};
const duration=ms=>{
 const s=Math.max(0,Math.ceil(ms/1000));
 return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
};
const show=()=>{$('lobby').hidden=Boolean(mode);$('play').hidden=!mode;$('again').hidden=true;$('message').textContent='';};
function draw(){
 const result=state.result;
 $('find-me').disabled=!state.mine;
 $('clock').textContent=result?'Round ended':duration(state.closes-Date.now())+' left';
 $('status').textContent=result
  ? (result.won ? (pair?'Court complete with '+result.pairs+' pairs in '+duration(result.elapsed)+'.':'Target reached.') :
     (pair?state.remaining+' pairs still needed at the buzzer.':'Time ran out.'))
    +(result.target?' Target '+result.target.toLocaleString()+' '+config.unit+'.':'')
    +(result.own?' Your figure '+result.own+' '+config.unit+'.':'')
    +(mode==='demo'?' Practice only.':result.amount?' '+result.amount+' tokens'+(result.credited?' credited.':' queued.'):'')
  : pair?(state.mine?.partner?'Paired. Tap the court to move together. ':'Waiting for a match. ')+state.remaining+' pairs to go.'
  : state.count+' in the '+(game==='height-lego'?'tower.':'pyramid.')+(state.count<((state.previousCount??0))?' A figure left.':'');
 if(mode==='demo'&&!result)$('status').textContent+=' '+demoTotal+' / '+target+' '+config.unit+'.';
 $('again').hidden=!(mode==='demo'&&result);
}
const bot=(id)=>{const p={id,name:id==='you'?'You':'Bot '+id,x:integer(80,490),y:integer(60,295),value:value(game),number:id==='you'?1:Date.now()};p.tx=p.x;p.ty=p.y;return p;};
function demo(){
 clearInterval(timer);figures.clear();camera={zoom:1,follow:false};generation++;mode='demo';active=null;ending=false;started=Date.now();nextBot=started+550;
 target=6000;
 state={closes:started+55000,players:[bot('you')],mine:{id:'you'},remaining:pair?6:0,count:1};
 let nextMatch=started+2300;
 if(pair){
  state.field=arena(state.count);
  for(const p of state.players){
   p.x=p.tx=integer(45,state.field.width-45);
   p.y=p.ty=integer(45,state.field.height-45);
  }
 }
 demoTotal=state.players[0].value;show();$('mode').textContent='Free demo';draw();
 timer=setInterval(()=>{
  if(state.result)return;
  const now=Date.now();
  if(!pair&&state.players.length>=5&&state.count%5===0&&now>=nextBot&&state.previousCount!==state.count){
   const departing=state.players.pop();
   demoTotal-=departing.value;
   state.previousCount=state.count;
   state.count--;
   state.departedAt=performance.now();
   nextBot=now+430;
  }
  if(now>=nextBot&&state.players.length<(pair?target:80)){
   const p=bot(String(now));
   state.count++;
   if(pair){
    state.field=arena(state.count);
    p.x=p.tx=integer(45,state.field.width-45);p.y=p.ty=integer(40,state.field.height-40);
   }
   state.players.push(p);
   demoTotal+=p.value;nextBot=now+(pair?120:650);
  }
  if(pair){
   const free=state.players.filter(p=>!p.partner);
   if(free.length>1&&now>=nextMatch){
    nextMatch=now+1050;
    const [a,b]=free;a.partner=b.id;b.partner=a.id;b.tx=a.x+30;b.ty=a.y;
    if(a.id==='you')state.mine.partner=b.id;
    if(b.id==='you')state.mine.partner=a.id;
    state.remaining--;
   }
   for(const p of state.players){
    if(!p.partner&&Math.hypot(p.tx-p.x,p.ty-p.y)<10){const field=state.field??arena(state.count);p.tx=integer(45,field.width-45);p.ty=integer(45,field.height-45);}
    step(p,9);
   }
  }
  const won=pair?state.remaining===0:demoTotal>=target;
  if(won||now>=state.closes)state.result={won,pairs:6,elapsed:now-started,target:pair?null:target,own:pair?null:state.players[0].value};
  draw();
 },120);
}
async function api(operation,params){
 const endpoint='/api/'+operation+'?round='+active;
 const response=await fetch(endpoint,params===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params),keepalive:operation==='leave'});
 const data=await response.json();
 if(!response.ok)throw Object.assign(new Error(data.error||'This round is unavailable.'),{status:response.status});
 return data;
}
let polling=false;
async function poll(){
 if(mode!=='live'||polling)return;
 const marker=generation;polling=true;
 try{const result=await api('state');if(marker!==generation)return;result.previousCount=state.count;state=result;draw();}
 catch(error){if(marker===generation)$('message').textContent=error.message;}
 finally{polling=false;}
}
async function join(id){
 const marker=++generation;
 active=id;ending=true;
 document.querySelectorAll('.round button').forEach(b=>{b.disabled=true;});
 try{
  const result=await api('join',{group});if(marker!==generation)return;
  state=result;figures.clear();camera={zoom:1,follow:false};mode='live';show();$('mode').textContent='Live round';draw();clearInterval(timer);timer=setInterval(poll,pair?950:5500);
 }catch(error){
  if(error.status===401){location.href='/auth/start';return;}
  $('message').textContent=error.message;void rounds();
 }finally{ending=false;}
}
async function rounds(){
 try{
  const data=await fetch('/api/rounds').then(r=>r.json());
  $('rounds').replaceChildren(...data.rounds.map(round=>{
   const block=document.createElement('div');block.className='round';
   const label=document.createElement('div'),small=document.createElement('small');
   label.textContent=new Date(round.opens).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
   const open=data.now>=round.opens&&data.now<round.closes;
   small.textContent=duration(round.seconds*1000)+' round'+(open?' · '+duration(round.closes-data.now)+' left':'');label.append(small);
   const button=document.createElement('button');button.textContent=open?(pair?'Join · 5 tokens':'Join free'):data.now>=round.closes?'Ended':'Upcoming';
   button.disabled=!open||ending;button.onclick=()=>{if(!ending)void join(round.id);};block.append(label,button);return block;
  }));
 }catch{$('message').textContent='Schedule unavailable. The free demo is ready.';}
}
$('demo').onclick=$('again').onclick=demo;
$('leave').onclick=async()=>{
 if(ending)return;
 ending=true;
 try{if(mode==='live'&&!state.result)await api('leave',{});}
 catch(error){$('message').textContent=error.message;ending=false;return;}
 generation++;clearInterval(timer);mode='';active=null;ending=false;show();void rounds();
};
$('court').addEventListener('pointerup',async event=>{
 if(!pair||!state?.mine?.partner||state.result)return;
 const r=$('court').getBoundingClientRect();
 if(!unproject)return;
 const point=unproject((event.clientX-r.left)/r.width*600,(event.clientY-r.top)/r.height*370);
 const field=state.field??arena(state.count);
 const x=Math.max(32,Math.min(field.width-56,point.x)),y=Math.max(36,Math.min(field.height-36,point.y));
 if(mode==='demo'){
  const a=state.players.find(p=>p.id==='you'),b=state.players.find(p=>p.id===a.partner);
  a.tx=x;a.ty=y;b.tx=x+30;b.ty=y;
 }else{
  const marker=generation;
  try{const updated=await api('move',{x,y});if(marker===generation){state=updated;draw();}}
  catch(error){$('message').textContent=error.message;}
 }
});
window.addEventListener('pagehide',()=>{if(mode==='live'&&!state?.result)navigator.sendBeacon('/api/leave?round='+active,new Blob(['{}'],{type:'application/json'}));});
void rounds();setInterval(()=>{if(!mode&&!ending)void rounds();},5000);

async function loadAccount(){
 try{
  const response=await fetch('/api/session',{cache:'no-store'});
  if(!response.ok)throw new Error('Balagan sign-in could not be checked.');
  const {username}=await response.json();
  $('login').hidden=Boolean(username);
  $('account').textContent=username?'Signed in as '+username:'';
 }catch(error){$('login').hidden=false;$('account').textContent=error.message;}
}
void loadAccount();
window.addEventListener('pageshow',event=>{if(event.persisted)void loadAccount();});
