import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import nbt from 'prismarine-nbt'
import YAML from 'yaml'
import {saveProgress,loadProgress,checkpoint} from './progress.mjs'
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
  assert.deepEqual(restored.value.Pos.value.value,[-2.5,67,36.5])
  assert.deepEqual(restored.value.Rotation.value.value,[90,0])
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

test('manual class sheet upserts, retains absent users and rejects damaged inputs', t => {
  const cwd = process.cwd(), root = mkdtempSync(join(tmpdir(),'sheet-'))
  process.chdir(root)
  t.after(() => { process.chdir(cwd); rmSync(root,{recursive:true,force:true}) })
  const dir = '.tigercraft/named-sessions/lab/economy'
  const plugin = dir+'/plugins/MinecraftEconomy'
  const player = dir+'/world/playerdata/'
  mkdirSync(plugin+'/companions',{recursive:true})
  mkdirSync(player,{recursive:true})
  const registry = profiles(dir+'/profiles.json')
  const accounts = {}, jobs = {}
  const add = name => {
    const id = randomUUID()
    registry.reserve(name,'Ember')
    accounts[id] = {name,cents:1234,day:1,placed:0}
    jobs[id] = 'MINER'
    const tags = nbt.comp({DataVersion:nbt.int(4671),Pos:nbt.list(nbt.double([1,2,3])),
      Inventory:nbt.list(nbt.comp([{Slot:nbt.byte(0),id:nbt.string('minecraft:apple'),count:nbt.int(3)}])),
      BukkitValues:nbt.comp({'minecrafteconomy:discovery_lily':nbt.byte(2),'minecrafteconomy:discovery_aby':nbt.byte(1)})})
    writeFileSync(player+id+'.dat',gzipSync(nbt.writeUncompressed(tags)))
    writeFileSync(plugin+'/companions/'+id+'.party',randomUUID()+',lily,35.5,true,52\n')
    return id
  }
  const file = 'class.tcsave'
  const save = () => {
    writeFileSync(plugin+'/ledger.yml',YAML.stringify({schema:3,origin:{x:0,z:0},accounts,jobs}))
    checkpoint(dir)
    return JSON.parse(readFileSync(file)).players
  }
  const first = add('Fox001'), absent = add('Fox002')
  assert.equal(existsSync(file),false)
  assert.equal(save().length,2)
  delete accounts[absent]
  delete jobs[absent]
  delete jobs[first]
  accounts[first].cents = 7301
  writeFileSync(plugin+'/companions/'+first+'.party','')
  for (let i=3;i<=20;i++) add('Fox'+String(i).padStart(3,'0'))
  const rows = save()
  assert.equal(rows.length,20)
  assert.equal(rows[0].account.cents,7301)
  assert.equal(rows[0].job,null)
  assert.equal(rows[0].companions,'')
  assert.equal(rows[1].id,absent)
  assert.equal(rows[1].job,'MINER')
  assert.deepEqual(rows[1].seen,['lily','aby'])
  assert.deepEqual(rows[1].caught,['lily'])
  assert.deepEqual(rows[1].inventory,[{slot:0,item:'minecraft:apple',count:3}])
  assert.deepEqual(save(),rows)
  loadProgress('friday',file)
  const restored = plugin.replace('/lab/','/friday/')
  const ledger = YAML.parse(readFileSync(restored+'/transfer.yml','utf8'))
  assert.equal(Object.keys(ledger.accounts).length,20)
  assert.equal(ledger.accounts[first].cents,7301)
  assert.equal(ledger.jobs[first],undefined)
  assert.match(readFileSync(restored+'/companions/'+absent+'.party','utf8'),/lily,35.5,true,52/)
  const good = readFileSync(file)
  const old = readFileSync(player+first+'.dat')
  rmSync(player+first+'.dat')
  assert.throws(save,/Missing player inventory/)
  assert.deepEqual(readFileSync(file),good)
  writeFileSync(player+first+'.dat',old)
  const bad = good.toString().replace('7301','7302')
  writeFileSync(file,bad)
  assert.throws(save,/checksum/)
  assert.equal(readFileSync(file,'utf8'),bad)
  assert.throws(() => loadProgress('broken',file),/checksum/)
})
