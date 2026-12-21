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
  for(const kind of ['north','santa','engine','coach','fish','fly','fir15','fir6','eave','bonnet','tophat']){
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
import { attachMotion, createMotion } from '../src/winterMotion.mjs'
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

test('sleigh speed ramps up, coasts, banks into a new heading and brakes',()=>{
  const m=createMotion(), me=player()
  const fly = keys => m.step(me,{...idle,...keys},'FLY',false,false)
  assert.ok(fly({}).y>0)
  for(let i=0;i<20;i++)fly({forward:true})
  assert.equal(m.speed,1.9)
  for(let i=0;i<20;i++)fly({})
  assert.ok(m.speed>1.42 && m.speed<1.44)
  me.yaw=Math.PI/2
  const turn=fly({})
  assert.ok(turn.x<0 && turn.z < -1.3)
  for(let i=0;i<10;i++)fly({back:true})
  assert.equal(m.speed,0)
  me.position.y=125
  assert.ok(fly({jump:true}).y<=0)
  assert.ok(fly({sneak:true}).y<0)
  assert.equal(m.step(me,idle,'TRAIN',false,false),undefined)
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
  bot.emit('forcedMove')
  assert.equal(driver.motion.speed,0)
  bot.blockAt=()=>({name:'snow_block'})
  bot.emit('physicsTickBegin')
  assert.deepEqual(bot.controlState,held)
  driver.dispose()
  for(const event of ['physicsTickBegin','entityPhysicsTick','forcedMove'])assert.equal(bot.listenerCount(event),0)
})

test('only the original compatible winter session can upgrade in place',()=>{
  const old=JSON.stringify([{...catalog.winter,version:'1.0.0',
    commit:'8c92317ab99245cb4f92d6015eb327e5dab84968',
    sha256:'176c4f4d2c6987497d5a539ce6e0b9920dd7ea55ad4160fbee68d8acd318c9eb'}],null,2)
  assert.equal(winterMotionUpgrade(['winter'],old),catalog.winter.version==='1.0.1')
  assert.equal(winterMotionUpgrade(['winter'],old.replace('1.0.0','1.0.7')),false)
  assert.equal(winterMotionUpgrade(['economy'],old),false)
})
