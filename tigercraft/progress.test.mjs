import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import nbt from 'prismarine-nbt'
import YAML from 'yaml'
import {saveProgress,loadProgress} from './progress.mjs'
import {profiles} from './profiles.mjs'

test('offline transfer preserves inventory, discoveries, currency, jobs, pets and identity',t=>{
  const cwd=process.cwd(),root=mkdtempSync(join(tmpdir(),'progress-'))
  process.chdir(root)
  t.after(()=>{process.chdir(cwd);rmSync(root,{recursive:true,force:true})})
  const dir='.tigercraft/named-sessions/old/economy', next=dir.replace('/old/','/next/')
  const plugin='/plugins/MinecraftEconomy'
  const id=randomUUID()
  for(const folder of [plugin+'/companions','/world/playerdata','/world/stats','/world/advancements'])
    mkdirSync(dir+folder,{recursive:true})
  const original=profiles(dir+'/profiles.json').reserve('CopperFox','Ember')
  const ledger={schema:3,origin:{x:0,z:0},accounts:{[id]:{name:'CopperFox',day:91,placed:3,cents:4215}},jobs:{[id]:'MINER'},owners:{'parcel-2':id},plots:{secret:{x:999}}}
  writeFileSync(dir+plugin+'/ledger.yml',YAML.stringify(ledger))
  const party=randomUUID()+',lily,35.5,true,52\n'+randomUUID()+',fernie,50,false,48\n'
  writeFileSync(dir+plugin+'/companions/'+id+'.party',party)
  const player=nbt.comp({
    DataVersion:nbt.int(4671),WorldUUIDMost:nbt.long([99,33]),SpawnX:nbt.int(-500),
    Inventory:nbt.list(nbt.comp([{Slot:nbt.byte(3),id:nbt.string('minecraft:diamond'),count:nbt.int(27),
      components:nbt.comp({'minecraft:custom_name':nbt.string('★ Keepsake')})}])),
    EnderItems:nbt.list(nbt.comp([{Slot:nbt.byte(2),id:nbt.string('minecraft:iron_ingot')}])),
    XpLevel:nbt.int(16),Pos:nbt.list(nbt.double([666,-28,932])),
    BukkitValues:nbt.comp({'minecrafteconomy:discovery_lily':nbt.byte(2),'minecrafteconomy:discovery_aby':nbt.byte(1)})
  })
  const dat='/world/playerdata/'+id+'.dat'
  writeFileSync(dir+dat,gzipSync(nbt.writeUncompressed(player)))
  for(const key of ['stats','advancements'])writeFileSync(dir+'/world/'+key+'/'+id+'.json','{"ok":1}')
  saveProgress('old','class.tcsave')
  assert.throws(()=>saveProgress('old','class.tcsave'))
  const file=readFileSync('class.tcsave')
  assert.doesNotMatch(gunzipSync(file.subarray(65)).toString(),/parcel-2|secret|owners|plots/)
  loadProgress('next','class.tcsave')
  const restored=nbt.parseUncompressed(gunzipSync(readFileSync(next+dat)))
  for(const key of ['Inventory','EnderItems','BukkitValues','XpLevel'])assert.deepEqual(restored.value[key],nbt.parseUncompressed(gunzipSync(readFileSync(dir+dat))).value[key])
  assert.deepEqual(restored.value.Pos.value.value,[.5,67,3.5])
  assert.equal(restored.value.WorldUUIDMost,undefined)
  assert.equal(restored.value.SpawnX,undefined)
  assert.equal(readFileSync(next+plugin+'/companions/'+id+'.party','utf8'),party)
  const transfer=YAML.parse(readFileSync(next+plugin+'/transfer.yml','utf8'))
  assert.deepEqual(transfer.accounts,ledger.accounts)
  assert.deepEqual(transfer.jobs,ledger.jobs)
  const registry=profiles(next+'/profiles.json')
  const code=readFileSync(next+'/private-codes.txt','utf8').trim().split(' ')[1]
  assert.equal(registry.reserve('copperfox','Ember',null,'bad'),null)
  assert.equal(registry.reserve('copperfox','Ember',null,code).username,'CopperFox')
  assert.equal(registry.reserve('copperfox','Ember',null,code),null)
  assert.equal(registry.reserve('copperfox','Ember',original.secret),null)
  assert.throws(()=>loadProgress('next','class.tcsave'))
  assert.throws(()=>loadProgress('../x','class.tcsave'))
  file[3]^=1
  writeFileSync('broken.tcsave',file)
  assert.throws(()=>loadProgress('broken','broken.tcsave'),/checksum/)
  assert.equal(existsSync(dir.replace('/old/','/broken/')),false)
  assert.deepEqual(nbt.parseUncompressed(gunzipSync(readFileSync(dir+dat))).value.Pos.value.value,[666,-28,932])
})
