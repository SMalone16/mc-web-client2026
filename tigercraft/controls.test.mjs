import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import loader from './input-map-loader.cjs'

function transform(path) {
  return loader.call({resourcePath:path},readFileSync(new URL('../node_modules/'+path,import.meta.url),'utf8'))
}
test('a touchscreen Chromebook with a fine pointer uses mouse slots',()=>{
  const source=transform('minecraft-inventory/src/hooks/useMobile.ts')
  const detect=new Function('window','navigator',source.slice(source.indexOf('function detectMobile'),source.indexOf('export function')).replace(': boolean','')+';return detectMobile()')
  for(const fine of [true,false]){
    assert.equal(detect({ontouchstart:null,matchMedia:q=>({matches:q.includes('fine')?fine:true})},{maxTouchPoints:10}),!fine)
  }
})
test('frame zero uses the map path and mounted Shift sends shift',()=>{
  assert.match(transform('minecraft-renderer/src/three/entities.ts'),/if \(mapNumber != null\)/)
  assert.match(transform('mineflayer/lib/plugins/entities.js'),/function dismount \(\)[\s\S]{0,300}shift: true/)
})
test('winter rendering can flush due steps only through Mineflayer’s own clock',()=>{
  const src=transform('mineflayer/lib/plugins/physics.js')
  const parts=src.slice(src.indexOf('  obj.flushWinterFrame ='),src.indexOf('  bot.physics = obj'))
  const timer=src.slice(src.indexOf('  function doPhysics ()'),src.indexOf('  function getHorsePassengerFeetOffsetY'))
  const rig=new Function(`
    let now=0,lastPhysicsFrameTime=0,timeAccumulator=0,catchupTicks=0
    const physicsTimestep=.05,PHYSICS_CATCHUP_TICKS=4,doPhysicsTimer=1
    const performance={now:()=>now},obj={},times=[]
    function tickPhysics(){times.push(obj.winterStepTime())}
    ${timer}
    ${parts}
    return {times,at:(t,frame)=>{now=t;frame?obj.flushWinterFrame():doPhysics()}}
  `)()
  rig.at(49.9,false)
  assert.equal(rig.times.length,0)
  rig.at(51,true)
  rig.at(52,true)
  rig.at(99.9,false)
  assert.deepEqual(rig.times.map(Math.round),[50])
  rig.at(201,true)
  assert.deepEqual(rig.times.map(Math.round),[50,100,150,200])
})
