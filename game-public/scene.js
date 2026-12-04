import {arena} from '/game.js';

const colors=['#df715c','#4d9bac','#9a73c7','#f2bc62','#86a665','#d886a9'];
const ink='#261f32';
const W=600,H=370;
const tone=id=>colors[[...String(id)].reduce((n,c)=>n+c.charCodeAt(0),0)%colors.length];
const poly=(ctx,points,fill,stroke)=>{
 ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
 if(fill){ctx.fillStyle=fill;ctx.fill();}
 if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
};
function oval(ctx,x,y,rx,ry,fill){
 ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
}
function box(ctx,x,y,w,h,depth,top,front,side){
 poly(ctx,[[x,y],[x+w,y],[x+w,y+h],[x,y+h]],front);
 poly(ctx,[[x,y],[x+depth,y-depth*.55],[x+w+depth,y-depth*.55],[x+w,y]],top);
 poly(ctx,[[x+w,y],[x+w+depth,y-depth*.55],[x+w+depth,y+h-depth*.55],[x+w,y+h]],side);
}
function avatar(ctx,p,x,y,size,mine,stack=false){
 ctx.save();ctx.translate(x,y);ctx.scale(size/32,size/32);
 oval(ctx,1,1,15,4,'#161a2a62');
 if(mine){
  ctx.beginPath();ctx.ellipse(0,0,18,7,0,0,7);ctx.lineWidth=2.5;ctx.strokeStyle='#fff2a8';ctx.stroke();
 }
 const coat=tone(p.id);
 if(stack){
  box(ctx,-14,-21,25,21,6,coat,coat,'#553956');
  for(const a of [-8,5])oval(ctx,a,-23,3,1.6,'#ffffff60');
  oval(ctx,-5,-13,1.4,1.7,ink);oval(ctx,5,-13,1.4,1.7,ink);
 }else{
  for(const a of [-5,5]){ctx.fillStyle='#333249';ctx.fillRect(a-2,-9,4,8);oval(ctx,a+1,0,3.4,1.3,'#252536');}
  const jersey=ctx.createLinearGradient(-10,-19,10,-7);jersey.addColorStop(0,coat);jersey.addColorStop(1,coat+'aa');
  ctx.beginPath();ctx.roundRect(-9,-23,18,16,5);ctx.fillStyle=jersey;ctx.fill();
  ctx.fillStyle='#ffedd5';ctx.fillRect(-5,-14,10,2);
  oval(ctx,-10,-15,2.6,5,coat);oval(ctx,10,-15,2.6,5,coat);
  oval(ctx,0,-28,7.5,8,'#e8b493');oval(ctx,-1,-32,7.6,4.4,'#513b40');
  oval(ctx,-2,-27,1,1.2,ink);oval(ctx,3,-27,1,1.2,ink);
 }
 if(p.name&&size>=16){
  ctx.font='600 10px system-ui';ctx.textAlign='center';
  const label=mine?'You':p.name.slice(0,13),width=ctx.measureText(label).width+9;
  ctx.beginPath();ctx.roundRect(-width/2,6,width,13,5);ctx.fillStyle=mine?'#fff2b9':'#202138db';ctx.fill();
  ctx.fillStyle=mine?ink:'#fff3e8';ctx.fillText(label,0,16);
 }
 ctx.restore();
}
export function render(canvas,view,game,camera={zoom:1,follow:false}){
 const resolution=Math.min(2.5,Math.max(1,(canvas.clientWidth||600)*devicePixelRatio/600));
 const width=Math.round(W*resolution),height=Math.round(H*resolution);
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 const ctx=canvas.getContext('2d');ctx.setTransform(width/W,0,0,height/H,0,0);
 const players=view.players??[];
 return game==='pair-us'?court(ctx,players,view,camera):stack(ctx,players,view,game,camera);
}
function court(ctx,players,view,camera){
 const f=view.field??arena(view.count??players.length);
 const local=players.find(p=>p.id===view.mine?.id);
 const zoom=camera.zoom||1;
 const fit=Math.min(1,600/f.width,370/f.height)*zoom;
 const projectBase=(x,y)=>[f.width/2+(x-f.width/2)*(.69+.29*y/f.height),y*.84];
 const center=camera.follow&&local?projectBase(local.x,local.y):[f.width/2,f.height*.42];
 const project=(x,y)=>{const [a,b]=projectBase(x,y);return [300+(a-center[0])*fit,185+(b-center[1])*fit];};
 const bg=ctx.createLinearGradient(0,0,0,370);bg.addColorStop(0,'#302b47');bg.addColorStop(1,'#66536f');
 ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 const bounds=(x1,y1,x2,y2)=>[project(x1,y1),project(x2,y1),project(x2,y2),project(x1,y2)];
 poly(ctx,bounds(-19,-14,f.width+19,f.height+14),'#182d39');
 const deck=bounds(0,0,f.width,f.height);
 poly(ctx,deck.map(([x,y])=>[x,y+9]),'#153e46');
 poly(ctx,deck,'#347d76');
 for(let i=0;i<10;i++){
  poly(ctx,bounds(0,f.height*i/10,f.width,f.height*(i+1)/10),i%2?'#3b8a80':'#377e78');
 }
 ctx.lineWidth=Math.max(1,2.15*fit);poly(ctx,bounds(12,11,f.width-12,f.height-11),null,'#d8ebc8');
 ctx.strokeStyle='#d8ebc8';
 const line=(a,b)=>{ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();};
 line(project(f.width/2,11),project(f.width/2,f.height-11));
 const [mx,my]=project(f.width/2,f.height/2);
 ctx.beginPath();ctx.ellipse(mx,my,46*fit,38*fit,0,0,Math.PI*2);ctx.stroke();
 for(const y of [22,f.height-68])poly(ctx,bounds(f.width*.34,y,f.width*.66,y+46),null,'#d8ebc8');
 for(const [x,y] of [[15,15],[f.width-15,15],[15,f.height-15],[f.width-15,f.height-15]]){
  const [a,b]=project(x,y);oval(ctx,a,b,4,3,'#ffe5a3');
 }
 const byId=new Map(players.map(p=>[p.id,p]));
 for(const p of players){
  const other=byId.get(p.partner);
  if(other&&p.id<other.id){
   const a=project(p.x,p.y),b=project(other.x,other.y);
   ctx.save();ctx.shadowColor='#ffd879';ctx.shadowBlur=8;ctx.strokeStyle='#ffe38d';
   ctx.lineWidth=Math.max(1,2.4*fit);line([a[0],a[1]-13*fit],[b[0],b[1]-13*fit]);ctx.restore();
  }
 }
 for(const p of [...players].sort((a,b)=>a.y-b.y)){
  const [x,y]=project(p.x,p.y);
  avatar(ctx,p,x,y,Math.max(12,33*fit*(.76+.37*p.y/f.height)),p.id===local?.id);
 }
 return (x,y)=>{
  const v=(y-185)/fit+center[1], worldY=v/.84;
  const u=(x-300)/fit+center[0];
  return {x:(u-f.width/2)/(.69+.29*worldY/f.height)+f.width/2,y:worldY};
 };
}
function stack(ctx,players,view,game,camera){
 const height=game==='height-lego';
 const bg=ctx.createLinearGradient(0,0,0,H);
 bg.addColorStop(0,height?'#353257':'#372d42');bg.addColorStop(1,height?'#9d7eaa':'#b48071');
 ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 oval(ctx,465,79,27,27,height?'#f5d5a9':'#ffd497');
 poly(ctx,[[0,252],[140,156],[224,235],[357,135],[600,243],[600,370],[0,370]],height?'#665477':'#755164');
 poly(ctx,[[0,295],[115,234],[250,265],[450,184],[600,258],[600,370],[0,370]],height?'#846582':'#966477');
 const x=height?236:139,w=height?116:305;
 oval(ctx,304,340,193,23,'#2d213d50');
 box(ctx,x,318,w,18,27,height?'#e2b987':'#e3ad80',height?'#966e72':'#a6695e','#614653');
 box(ctx,x+17,315,w-34,4,16,height?'#f2cf9c':'#f3c69b','#c18d7c','#8c5a57');
 const local=players.find(p=>p.id===view.mine?.id);
 const visible=height?(camera.follow&&local?[local]:[...players].sort((a,b)=>(a.number??0)-(b.number??0)).slice(-10)):players.slice(-15);
 const towerStep=Math.min(34,247/Math.max(1,visible.length-1));
 const elapsed=Math.max(0,performance.now()-(view.departedAt??-1000));
 const drop=elapsed<310?24*(1-elapsed/310)**2:0;
 visible.forEach((p,i)=>{
  if(height){
   const lean=Math.sin(i*.68)*9;
   const y=311-i*towerStep-drop,mine=p.id===view.mine?.id;
   avatar(ctx,{...p,name:''},300+lean,y,Math.min(41,towerStep*1.34),mine,true);
   if(mine){ctx.font='700 13px system-ui';ctx.fillStyle='#fff2c5';ctx.fillText('You',242,y-7);}
  }else{
   let row=0,n=i,width=Math.ceil((Math.sqrt(8*visible.length+1)-1)/2);
   while(n>=width){n-=width;row++;width--;}
   avatar(ctx,{...p,name:''},300+(n-(width-1)/2)*56,312-row*46-drop,42,p.id===view.mine?.id);
  }
 });
 const hidden=Math.max(0,(view.count??visible.length)-(height?10:15));
 if(hidden){
  ctx.fillStyle='#fff0dd';ctx.font='600 15px system-ui';
  ctx.fillText(hidden.toLocaleString()+' below the visible stack',20,34);
 }
}
