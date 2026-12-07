const express=require('express');
const http=require('http');
const {Server}=require('socket.io');
const path=require('path');
const app=express(),server=http.createServer(app);
const io=new Server(server);
const rooms=new Map(),MAX=4;
app.use(express.static(path.join(__dirname,'public')));
app.get('/health',(_q,res)=>res.json({ok:true,rooms:rooms.size}));
function snapshot(room){return [...room.players.values()].map(p=>({...p}))}
function publish(code){const r=rooms.get(code);if(r)io.to(code).emit('room:update',{code,players:snapshot(r)})}
function code(){const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let c;do{c=Array.from({length:5},()=>chars[Math.random()*chars.length|0]).join('')}while(rooms.has(c));return c}
function join(socket,c,name,color){
 const r=rooms.get(c);if(!r)return socket.emit('room:error','Room not found');
 if(r.players.size>=MAX)return socket.emit('room:error','Room is full (4/4)');
 if(r.started)return socket.emit('room:error','Match already started');
 socket.join(c);socket.data.room=c;
 r.players.set(socket.id,{id:socket.id,name:String(name||'Player').slice(0,16),color:Number(color)||0x354e5b,x:-5+r.players.size*2,y:0,z:5,rotation:0,health:100,alive:true,lastHit:0,lastState:Date.now(),lastStatePacket:0,lastRevive:0});
 socket.emit('room:joined',{code:c,players:snapshot(r)});publish(c);
}
io.on('connection',socket=>{
 socket.on('room:create',({name,color}={})=>{const c=code();rooms.set(c,{players:new Map(),started:false});join(socket,c,name,color)});
 socket.on('room:join',({code:c,name,color}={})=>join(socket,String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5),name,color));
 socket.on('player:state',s=>{const c=socket.data.room,r=rooms.get(c),p=r?.players.get(socket.id);if(!p||!s||typeof s!=='object')return;const now=Date.now();if(now-p.lastStatePacket<35)return;p.lastStatePacket=now;const elapsed=Math.max(.05,Math.min(.5,(now-p.lastState)/1000));const nx=clamp(s.x,-205,205),nz=clamp(s.z,-205,205),ny=clamp(s.y,0,60);const dx=nx-p.x,dz=nz-p.z,limit=18*elapsed+1.8,dist=Math.hypot(dx,dz);if(dist>limit){const k=limit/dist;p.x+=dx*k;p.z+=dz*k}else{p.x=nx;p.z=nz}p.y=ny;p.rotation=clamp(s.rotation,-100,100);p.lastState=now;socket.to(c).emit('player:state',p)});
 socket.on('player:revive',({targetId}={})=>{const c=socket.data.room,r=rooms.get(c),helper=r?.players.get(socket.id),target=r?.players.get(String(targetId||''));if(!helper||!target||!r.started||!helper.alive||target.alive||target.health>0||Date.now()-helper.lastRevive<2500)return;const dx=helper.x-target.x,dz=helper.z-target.z;if(dx*dx+dz*dz>36)return;helper.lastRevive=Date.now();target.health=60;target.alive=true;io.to(c).emit('player:health',{id:target.id,health:60,alive:true,by:helper.id,revived:true});publish(c)});
 socket.on('player:hit',({targetId,damage}={})=>{const c=socket.data.room,r=rooms.get(c),attacker=r?.players.get(socket.id),target=r?.players.get(String(targetId||''));if(!attacker||!target||target.id===attacker.id||!attacker.alive||!target.alive||!r.started)return;const dx=attacker.x-target.x,dz=attacker.z-target.z;if(dx*dx+dz*dz>80*80)return;const now=Date.now();if(now-attacker.lastHit<180)return;attacker.lastHit=now;const amount=clamp(damage,1,25);target.health=Math.max(0,target.health-amount);if(target.health===0)target.alive=false;io.to(c).emit('player:health',{id:target.id,health:target.health,alive:target.alive,by:attacker.id});if(!target.alive)io.to(c).emit('player:eliminated',{id:target.id,by:attacker.id});publish(c)});
 socket.on('chat:send',({text}={})=>{const c=socket.data.room,r=rooms.get(c),p=r?.players.get(socket.id);text=String(text||'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,160);if(p&&text)io.to(c).emit('chat:message',{name:p.name,text})});
 socket.on('match:start',()=>{const c=socket.data.room,r=rooms.get(c);if(r&&!r.started&&r.players.has(socket.id)){r.started=true;io.to(c).emit('match:started')}});
 socket.on('disconnect',()=>{const c=socket.data.room,r=rooms.get(c);if(!r)return;r.players.delete(socket.id);if(!r.players.size)rooms.delete(c);else publish(c)});
});
function clamp(v,a,b){v=Number(v);return Number.isFinite(v)?Math.max(a,Math.min(b,v)):0}
const port=process.env.PORT||3000;server.listen(port,()=>console.log(`Listening on http://localhost:${port}`));
