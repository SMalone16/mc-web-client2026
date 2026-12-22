import {test} from 'node:test'
import assert from 'node:assert/strict'
import {decode,model} from '../src/winter.mjs'
import {select} from './paper.mjs'

test('winter has a dedicated world and preserves existing numbers',()=>{
  assert.deepEqual(select('19'),['winter'])
  assert.deepEqual(select('18'),['wrestling'])
  assert.throws(()=>select('winter,trees'))
  assert.throws(()=>select('19,7'))
})
test('bounded winter snapshots distinguish transient and static geometry',()=>{
  const status=decode('FLY - 0 60 1 4 Deliver a toy\nnorth 50 6440 2500 -9000\nfly17 50 7000 -50 18000\nfall12 50 6400 0 2900\nrail1 400 6410 5450 -9000')
  assert.deepEqual(status.rows.map(r=>r.kind),['north','fly','fall12','coach'])
  assert.equal(status.rows[1].z,-.5)
  assert.equal(status.rows[2].angle,29)
  assert.equal(status.task,'Deliver a toy')
  assert.equal(decode('lights\nfir15 50 6400 1450 0\nfir505 0 1 2 3\neave 0 1 NaN 4').rows.length,1)
  assert.equal(decode('bad data'),undefined)
})
test('winter assets have finite geometry, a lead reindeer and opaque depth',()=>{
  for(const kind of ['north','santa','engine','coach','fly','fir15','fir6','eave','bonnet','tophat']){
    const g=model(kind)
    if(kind==='north')assert.equal(g.children.filter(x=>x.name==='team').length,5)
    for(const m of g.children){
      const {position,color}=m.geometry.attributes
      assert.ok(position.count>0 && position.count===color.count)
      assert.ok(position.array.every(Number.isFinite))
      assert.ok(m.material.depthWrite && !m.material.transparent)
      m.geometry.dispose()
      m.material.dispose()
    }
  }
})

import { EventEmitter } from 'node:events'
import { Vec3 } from 'vec3'
import { attachMotion, createMotion, createTrack, winterCameraActive } from '../src/winterMotion.mjs'
import { catalog, winterMotionUpgrade } from './paper.mjs'

const idle = { forward:false, back:false, left:false, right:false, jump:false, sprint:false, sneak:false }
const player = () => ({ position:new Vec3(0,64,0), velocity:new Vec3(0,-.08,0), yaw:0, pitch:0, onGround:true })

test('local glide keeps moving between server snapshots, with sharp brakes and held-key turn', () => {
  const m=createMotion(), me=player()
  const ice = keys => m.step(me, {...idle,...keys}, 'WALK', true, false)
  ice({forward:true})
  ice({})
  for(let t=0;t<24;t++) ice({forward:true})
  assert.equal(m.speed,.72)
  assert.ok(ice({}).z < -.7)
  assert.ok(ice({left:true}).x<0)
  ice({back:true})
  ice({})
  assert.equal(Math.abs(ice({back:true}).z),0)
  assert.equal(m.step(me,idle,'WALK',false,false),undefined)
  assert.equal(m.skating,false)
})

test('long skate before a jump keeps the travel vector through an airborne half turn',()=>{
  const m=createMotion(), me=player()
  for(let i=0;i<100;i++)m.step(me,{...idle,forward:true},'WALK',true,false)
  const start=m.step(me,{...idle,jump:true},'WALK',true,false)
  assert.equal(start.y,.55)
  me.onGround=false
  for(let i=0;i<10;i++){
    const spin=m.step(me,{...idle,left:true},'WALK',false,false)
    me.yaw=spin.yaw
    assert.equal(spin.x,start.x)
    assert.equal(spin.z,start.z)
  }
  assert.ok(Math.abs(me.yaw-Math.PI)<1e-6)
  me.onGround=true
  assert.equal(m.step(me,idle,'WALK',true,true).z,0)
  assert.equal(m.skating,false)
})

test('a sleigh must roll and rotate, loses lift in a stall and cannot hover',()=>{
  const m=createMotion(), me=player()
  const fly = keys => m.step(me,{...idle,...keys},'FLY',false,false)
  for(let i=0;i<40;i++) assert.ok(fly({jump:true}).y<=0)
  assert.equal(m.speed,0)
  let distance=0
  for(let i=0;i<27;i++){
    const v=fly({forward:true,jump:true})
    assert.ok(v.y<=0)
    distance-=v.z
  }
  assert.ok(distance>10)
  assert.ok(fly({forward:true,jump:true}).y>0)
  me.onGround=false
  for(let i=0;i<45;i++)fly({forward:true})
  assert.equal(m.speed,1.9)
  me.yaw=Math.PI/2
  const turn=fly({})
  assert.ok(turn.x<0 && turn.z < -1.8 && m.bank>0)
  for(let i=0;i<60;i++)fly({back:true,jump:true})
  assert.equal(m.phase,'Stall')
  assert.ok(fly({jump:true}).y<0)
  assert.equal(m.step(me,idle,'TRAIN',false,false),undefined)
})

test('level taxi, climb, descent, flare and rollout retain forward momentum',()=>{
  const m=createMotion(), me=player()
  const fly = keys => m.step(me,{...idle,...keys},'FLY',false,false)
  for(let i=0;i<36;i++)assert.ok(fly({forward:true}).y<=0)
  assert.equal(m.phase,'Rotate')
  for(let i=0;i<3;i++)fly({jump:true,forward:true})
  assert.equal(m.phase,'Flight')
  me.onGround=false
  for(let i=0;i<20;i++)fly({forward:true,jump:true})
  me.position.y=125
  assert.ok(fly({jump:true}).y<=0)
  me.position.y=74
  for(let i=0;i<22;i++)fly({sneak:true})
  const descent=fly({sneak:true})
  assert.ok(descent.y<-.2)
  for(let i=0;i<7;i++)fly({})
  assert.ok(fly({jump:true}).y>descent.y)
  me.onGround=true
  assert.ok(fly({jump:true}).y<0)
  assert.equal(m.phase,'Rollout')
  assert.ok(m.speed>1)
  for(let i=0;i<20;i++)fly({back:true})
  assert.equal(m.speed,0)
})

test('every frame advances evenly at 30, 60 and 144 Hz across physics ticks',()=>{
  for (const hz of [30,60,144]){
    const track=createTrack(), me=player(), motion={heading:0,bank:0,pitch:0}
    let tick=0, last
    for(let frame=0;frame<hz*3;frame++){
      const now=frame*1000/hz
      while(tick*50<=now){
        me.position.z=-.39*tick
        me.yaw=(tick*.1+Math.PI)%(2*Math.PI)-Math.PI
        track.push(me,motion,tick*50)
        tick++
      }
      const pose=track.sample(me,now)
      if(now>110){
        assert.ok(Math.abs(last.pos.z-pose.pos.z-7.8/hz)<1e-7)
        const dy=pose.yaw-last.yaw
        assert.ok(Math.abs(Math.atan2(Math.sin(dy),Math.cos(dy))-2/hz)<1e-7)
      }
      last=pose
    }
  }
})

test('a batched step, a wall and a teleport never extrapolate through geometry',()=>{
  const track=createTrack(), me=player(), motion={heading:0,bank:0,pitch:0}
  for(const [time,z] of [[0,0],[50,-.4],[150,-.8],[150,-1],[200,-1]]){
    me.position.z=z
    track.push(me,motion,time)
  }
  assert.ok(track.sample(me,160).pos.z> -1)
  assert.equal(track.sample(me,400).pos.z,-1)
  me.position.z=100
  track.push(me,motion,425)
  assert.equal(track.sample(me,425).pos.z,100)
  track.clear()
  assert.equal(track.sample(me,426),undefined)
})

test('normal walking and real player_input survive the local collision step and disconnect',()=>{
  const bot=Object.assign(new EventEmitter(),{entity:player(),physicsEnabled:true,
    blockAt:()=>({name:'packed_ice'}), controlState:{...idle,forward:true,sprint:true},
    spoofControlState(k,v){this.controlState[k]=v}})
  const held={...bot.controlState}
  const driver=attachMotion(bot,()=>({mode:'WALK',down:false}))
  bot.emit('physicsTickBegin')
  assert.deepEqual(bot.controlState,idle)
  assert.ok(bot.entity.velocity.z<0)
  bot.emit('entityPhysicsTick')
  assert.deepEqual(bot.controlState,held)
  assert.equal(winterCameraActive(bot),true)
  bot.emit('forcedMove')
  assert.equal(winterCameraActive(bot),false)
  assert.equal(driver.motion.speed,0)
  bot.blockAt=()=>({name:'snow_block'})
  bot.emit('physicsTickBegin')
  assert.deepEqual(bot.controlState,held)
  driver.dispose()
  for(const event of ['physicsTickBegin','entityPhysicsTick','forcedMove'])assert.equal(bot.listenerCount(event),0)
})

test('all three earlier winter releases can upgrade in place',()=>{
  const old=JSON.stringify([{...catalog.winter,version:'1.0.0',
    commit:'8c92317ab99245cb4f92d6015eb327e5dab84968',
    sha256:'176c4f4d2c6987497d5a539ce6e0b9920dd7ea55ad4160fbee68d8acd318c9eb'}],null,2)
  const yesterday=JSON.stringify([{...catalog.winter,version:'1.0.1',
    commit:'cd918f68da7bbe9d37e920aa90d2793606985ef7',
    sha256:'8228fa754f6d6a975f79c4d6490156875c1d59c4ca5fcff506667b115198c2fe'}],null,2)
  const previous=JSON.stringify([{...catalog.winter,version:'1.1.0',
    commit:'725f7d14e0b94b8a285ab24c7c8bd52d9a2c26a5',
    sha256:'dcb7abfbc816c442a2a4a84ca7e7d60849b442a63bacad62a4becd3183ed30c9'}],null,2)
  assert.equal(winterMotionUpgrade(['winter'],previous),true)
  assert.equal(winterMotionUpgrade(['winter'],old),true)
  assert.equal(winterMotionUpgrade(['winter'],yesterday),true)
  assert.equal(winterMotionUpgrade(['winter'],yesterday.replace('Lantern','Other')),false)
  assert.equal(winterMotionUpgrade(['winter'],old.replace('1.0.0','1.0.7')),false)
  assert.equal(winterMotionUpgrade(['economy'],old),false)
})

test('mouse look never snaps back when the next physics sample arrives',()=>{
  const track=createTrack(), me=player(), m={heading:0,bank:0,pitch:0}
  track.push(me,m,0,0)
  me.yaw=1
  assert.equal(track.sample(me,30).yaw,1)
  track.push(me,m,50,0)
  assert.equal(track.sample(me,55).yaw,1)
})

import {startWinterMusic,winterMusicActive} from '../src/winterMusic.mjs'

test('winter jingles cycle on the audio clock, follow both sliders and stop on exit',()=>{
  const bot={}, options={enableMusic:true,volume:50,musicVolume:25}
  let ctx, timer, closed=false
  const gains=[], notes=[], events=new Set()
  const win={
    addEventListener:type=>events.add(type),removeEventListener:type=>events.delete(type),
    setInterval:fn=>{timer=fn;return 1},clearInterval:()=>{timer=null},
    AudioContext: class {
      constructor(){ctx=this;this.state='running';this.currentTime=0}
      createGain(){return {connect(){},gain:{setTargetAtTime:v=>gains.push(v),setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}}}
      createOscillator(){return {frequency:{},connect:g=>g,start(t){notes.push([t,this.frequency.value])},stop(){}}}
      async close(){closed=true}
    }
  }
  const cleanup=startWinterMusic(bot,options,win)
  assert.ok(winterMusicActive(bot))
  for(let i=0;i<700;i++){ctx.currentTime=i/10;timer()}
  assert.ok(notes.length>500 && notes.every(([t,hz])=>t>=0 && hz>0 && hz<10000))
  const count=notes.length
  options.volume=0
  ctx.currentTime=71;timer()
  assert.equal(notes.length,count)
  options.volume=100;options.musicVolume=40
  ctx.currentTime=72;timer()
  options.enableMusic=false
  ctx.currentTime=73;timer()
  assert.deepEqual(gains,[.125,0,.4,0])
  cleanup()
  assert.ok(closed && !timer && !events.size && !winterMusicActive(bot))
})

import { bearing } from '../src/winter.mjs'
import { patterns, speaking, startVoice } from '../src/winterVoice.mjs'
import clips from '../src/winterAudio.mjs'
import { lines } from '../src/winterLines.mjs'

test('quest markers are independent, directional and bounded',()=>{
  const data=decode('WALK - 0 84 0 0 Down the lit chimney\ntarget 350 7300 -150 0\nparcel1 50 6408 0 0\nparcel1 750 6408 0 0\ntreats2 450 6551 0 0\nparcel8 50 0 0 0')
  assert.equal(new Set(data.rows.map(row=>row.key)).size,4)
  assert.equal(bearing({x:3.5,z:1.5},0,data.rows[0]),'↑ 3m   •   ')
  assert.equal(bearing({x:3.5,z:1.5},Math.PI/2,data.rows[0]),'→ 3m   •   ')
  assert.equal(bearing({x:3.5,z:-1},0,data.rows[0]),'')
  for (const id of ['parcel0','parcel1','parcel2','treats0','treats1','treats2','elf']) {
    const mesh=model(id).children[0]
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
})

test('three distinct full grid guides use exactly the four kit ingredients',()=>{
  assert.equal(new Set(patterns.map(p=>p[1])).size,3)
  for(const [,pattern] of patterns){
    assert.equal(pattern.length,9)
    assert.equal([...pattern.trim().replaceAll(' ','')].sort().join(''),'PRSW')
  }
})

test('voice assets cover the script, interrupt for last call and caption while muted',async t=>{
  assert.deepEqual(Object.keys(clips),Object.keys(lines))
  for(const value of Object.values(clips))assert.equal(Buffer.from(value,'base64').subarray(0,3).toString(),'ID3')
  const old=globalThis.document
  t.after(()=>{globalThis.document=old})
  let caption, player
  globalThis.document={body:{append(el){caption=el}},createElement:()=>({style:{},setAttribute(){},remove(){caption=null}})}
  const win={setTimeout,clearTimeout,Audio:class{
    constructor(url){player=this;this.url=url}
    async play(){}
    pause(){this.paused=true}
  }}
  const bot={},options={volume:40},v=startVoice(bot,options,win,Promise.resolve({default:clips}))
  t.after(()=>v.dispose())
  v.say('welcome')
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(speaking.has(bot))
  assert.equal(player.volume,.4)
  const first=player
  v.say('last')
  assert.ok(first.paused && player.url.endsWith(clips.last))
  assert.ok(caption.textContent.endsWith(lines.last))
  options.volume=0
  v.update('')
  assert.equal(player.volume,0)
  v.say('missed')
  assert.ok(caption.textContent.endsWith(lines.missed))
  assert.ok(!speaking.has(bot))
  v.dispose()
  assert.equal(caption,null)
})

import installPluginChannels from 'minecraft-protocol/src/client/pluginChannels.js'
import { registerWinterChannels } from '../src/winter.mjs'

test('Winter login serializes all channels through the pinned protocol writer before world setup', () => {
  for (const motion of [true, false]) {
    const client = new EventEmitter()
    const received = []
    client.write = (packet, { channel, data }) => {
      assert.equal(packet, 'custom_payload')
      assert.equal(channel, 'minecraft:register')
      received.push(...data.toString('utf8').split('\0').filter(Boolean))
    }
    installPluginChannels(client, {version:'1.21.11'})
    client.once('login', () => registerWinterChannels(client, motion))
    let initialized = false
    client.once('login', () => { initialized = true })
    client.emit('login')
    assert.ok(initialized)
    assert.deepEqual(received, motion ? ['pawling:winter','pawling:runners','pawling:santa'] : ['pawling:winter','pawling:santa'])
  }
})
