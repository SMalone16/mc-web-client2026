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
