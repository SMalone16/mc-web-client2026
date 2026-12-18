// The launcher holds the lab lock. Live checkpoints run inside the console save barrier.
// Never extract a user-supplied path or copy a world, plug-in or permission file.
import {createHash, randomBytes} from 'node:crypto'
import {mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, renameSync, rmSync, mkdtempSync, linkSync, statSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gzipSync, gunzipSync} from 'node:zlib'
import nbt from 'prismarine-nbt'
import YAML from 'yaml'

const limit = 128 * 1024 * 1024
const plugin = 'plugins/MinecraftEconomy'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const hash = data => createHash('sha256').update(data).digest('hex')
const groups = {
  playerdata: ['world/playerdata', '.dat'],
  stats: ['world/stats', '.json'],
  advancements: ['world/advancements', '.json'],
  companions: [plugin+'/companions', '.party']
}
function session (label) {
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(label || '')) throw Error('Specify a valid SESSION')
  return resolve('.tigercraft/named-sessions', label, 'economy')
}
function verifyProfiles (profiles) {
  if (!Array.isArray(profiles) || profiles.some(p => !/^[a-zA-Z0-9_]{3,16}$/.test(p.username) ||
      !/^[0-9a-f]{64}$/.test(p.owner) || typeof p.skin !== 'string') ||
      new Set(profiles.map(p => p.username.toLowerCase())).size !== profiles.length) throw Error('Invalid profiles')
}
function portable (ledger) {
  if (ledger.schema !== 3 || ledger.origin?.x !== 0 || ledger.origin?.z !== 0) throw Error('Expected an origin-centered schema 3 ledger')
  const {accounts = {}, jobs = {}} = ledger
  for (const [id,a] of Object.entries(accounts)) {
    if (!uuid.test(id) || !Number.isSafeInteger(a.cents) || a.cents<0 || !Number.isSafeInteger(a.day) ||
        !Number.isSafeInteger(a.placed)) throw Error('Invalid account')
  }
  for (const [id,job] of Object.entries(jobs)) {
    if (!Object.hasOwn(accounts,id) || !['FARMER','HUNTER','LUMBERJACK','MINER','WARRIOR'].includes(job)) throw Error('Invalid job')
  }
  return {schema:3,origin:{x:0,z:0},accounts,jobs}
}
function relocate (bytes) {
  const data = nbt.parseUncompressed(gunzipSync(bytes,{maxOutputLength:16*1024*1024}))
  const tags = data.value
  if (data.type !== 'compound' || (tags.Inventory && tags.Inventory.type !== 'list') || tags.Pos?.type !== 'list' || !tags.DataVersion) throw Error('Invalid player save')
  for (const k of ['WorldUUIDMost','WorldUUIDLeast','world','RootVehicle','SpawnX','SpawnY','SpawnZ','SpawnAngle',
    'SpawnDimension','SpawnForced','SpawnWorld','respawn','LastDeathLocation','enteredNetherPosition','PortalCooldown',
    'SleepingX','SleepingY','SleepingZ','Leash']) delete tags[k]
  tags.Pos = nbt.list(nbt.double([-2.5,67,36.5]))
  tags.Motion = nbt.list(nbt.double([0,0,0]))
  tags.Rotation = nbt.list(nbt.float([90,0]))
  tags.Dimension = nbt.string('minecraft:overworld')
  tags.FallDistance = nbt.float(0)
  tags.fall_distance = nbt.double(0)
  tags.Fire = nbt.short(-20)
  tags.OnGround = nbt.byte(1)
  return gzipSync(nbt.writeUncompressed(data))
}
function validate (data) {
  if(data.format !== 'TigerCraft-1.21.11-v1') throw Error('Unsupported progress file')
  verifyProfiles(data.profiles)
  const ledger = portable(data.ledger)
  for (const group of Object.keys(groups)) {
    if (!Array.isArray(data[group])) throw Error('Missing '+group)
    const ids = new Set()
    for (const [id,base64] of data[group]) {
      if(!uuid.test(id) || ids.has(id) || typeof base64 !== 'string') throw Error('Invalid or duplicate save entry')
      ids.add(id)
      const bytes = Buffer.from(base64,'base64')
      if(group==='playerdata') relocate(bytes)
      if(group==='advancements' || group==='stats') JSON.parse(bytes)
    }
  }
  const ids = new Set(data.playerdata.map(([id])=>id))
  if(!data.profiles.length || !Object.keys(ledger.accounts).length)throw Error('No student profiles or accounts to export')
  const names=new Set(data.profiles.map(p=>p.username))
  if(Object.values(ledger.accounts).some(a=>!names.has(a.name)))throw Error('A saved account has no matching profile. Check profiles.json.')
  if(!ids.size || Object.keys(ledger.accounts).some(id=>!ids.has(id)) || data.companions.some(([id])=>!ids.has(id)))
    throw Error('Missing player inventory. Stop Paper cleanly and verify the original session.')
  return ledger
}
function collect (dir) {
  const data = {format:'TigerCraft-1.21.11-v1', created:new Date().toISOString(),
    profiles:JSON.parse(readFileSync(join(dir,'profiles.json'))),
    ledger:portable(YAML.parse(readFileSync(join(dir,plugin,'ledger.yml'),'utf8')))}
  for (const [group,[path,ext]] of Object.entries(groups)) {
    const folder = join(dir,path)
    data[group] = []
    if(!existsSync(folder)) {
      if(group==='companions') throw Error('Missing companions directory')
      continue
    }
    for (const name of readdirSync(folder)) {
      if(!name.endsWith(ext))continue
      data[group].push([name.slice(0,-ext.length),readFileSync(join(folder,name)).toString('base64')])
    }
  }
  validate(data)
  return data
}
export function saveProgress (label, file) {
  const data = collect(session(label))
  const payload = Buffer.from(JSON.stringify(data))
  if(payload.length>limit) throw Error('Progress snapshot too large')
  const tmp = file+'.'+randomBytes(8).toString('hex')+'.tmp'
  try {
    writeFileSync(tmp, Buffer.concat([Buffer.from(hash(payload)+'\n'),gzipSync(payload)]),{flag:'wx', mode:0o600})
    linkSync(tmp,file) // exclusive, even if another process created the destination
  } finally { rmSync(tmp,{force:true}) }
  console.log('Saved',data.playerdata.length,'players to',file)
}
// One private, checksummed JSON sheet. Inventory and journal summaries are
// readable. The compressed player NBT retains exact item components and flags.
const sheetFormat = 'TigerCraft-1.21.11-sheet-v2'
function rows (data) {
  const files = Object.fromEntries(Object.keys(groups).map(k => [k, new Map(data[k])]))
  const profiles = new Map(data.profiles.map(p => [p.username, p]))
  return Object.entries(data.ledger.accounts).map(([id, account]) => {
    const {username,skin,owner} = profiles.get(account.name)
    const playerdata = files.playerdata.get(id)
    const tags = nbt.parseUncompressed(gunzipSync(Buffer.from(playerdata,'base64'),{maxOutputLength:16*1024*1024})).value
    const inventory = (tags.Inventory?.value.value || []).map(item => ({
      slot:item.Slot?.value, item:item.id?.value, count:item.count?.value ?? 1
    }))
    const seen = [], caught = []
    const prefix = 'minecrafteconomy:discovery_'
    for (const [key,flag] of Object.entries(tags.BukkitValues?.value || {})) {
      if (!key.startsWith(prefix)) continue
      if (flag.value >= 1) seen.push(key.slice(prefix.length))
      if (flag.value === 2) caught.push(key.slice(prefix.length))
    }
    return {username,id,account,job:data.ledger.jobs[id] ?? null,inventory,seen,caught,
      skin,owner,companions:files.companions.get(id),playerdata,
      stats:files.stats.get(id),advancements:files.advancements.get(id)}
  })
}
function fromRows (players) {
  const ledger = {schema:3,origin:{x:0,z:0},accounts:{},jobs:{}}
  const data = {format:'TigerCraft-1.21.11-v1',profiles:[],ledger,playerdata:[],companions:[],stats:[],advancements:[]}
  for (const row of players) {
    const {id,username,skin,owner,account,job} = row
    if (!uuid.test(id) || Object.hasOwn(ledger.accounts,id) || account.name !== username)
      throw Error('Duplicate or mismatched student identity')
    data.profiles.push({username,skin,owner})
    ledger.accounts[id] = account
    if (job !== null) ledger.jobs[id] = job
    for (const group of Object.keys(groups)) {
      if (row[group] !== undefined) data[group].push([id,row[group]])
    }
  }
  validate(data)
  return data
}
export function checkpoint (dir) {
  const file = resolve('class.tcsave')
  const current = rows(collect(dir))
  const previous = existsSync(file) ? rows(readProgress(file)) : []
  const byId = new Map(previous.map(p => [p.id,p]))
  for (const row of current) {
    const old = byId.get(row.id)
    if (old && old.username !== row.username) throw Error('Conflicting username for saved UUID')
    // A new row is a complete replacement. Quitting a job or losing the
    // last companion must not resurrect data from the previous checkpoint.
    byId.set(row.id,row)
  }
  const players = [...byId.values()].sort((a,b) => a.username.localeCompare(b.username))
  fromRows(players) // also catches duplicate names with different UUIDs
  const payload = JSON.stringify({format:sheetFormat,created:new Date().toISOString(),
    checksum:hash(JSON.stringify(players)),players},null,2)
  if (Buffer.byteLength(payload)>limit) throw Error('Class sheet too large')
  const tmp = file+'.'+randomBytes(8).toString('hex')+'.tmp'
  try {
    writeFileSync(tmp,payload,{mode:0o600,flag:'wx',flush:true})
    readProgress(tmp)
    renameSync(tmp,file)
  } finally { rmSync(tmp,{force:true}) }
  console.log('Class sheet:',current.length,'current,',players.length-current.length,'retained,',players.length,'total.')
}

function readProgress (file) {
  if(statSync(file).size>limit+65536)throw Error('Progress file too large')
  const raw = readFileSync(file)
  if (raw[0] === 123) {
    const {format, players, checksum} = JSON.parse(raw)
    if (format !== sheetFormat || !Array.isArray(players) || hash(JSON.stringify(players)) !== checksum)
      throw Error('Invalid sheet or checksum mismatch')
    return fromRows(players)
  }
  const payload = gunzipSync(raw.subarray(65),{maxOutputLength:limit})
  if(hash(payload)!==raw.subarray(0,64).toString()) throw Error('Progress checksum mismatch')
  const data = JSON.parse(payload)
  validate(data)
  return data
}
export function loadProgress (label, file) {
  const dir = session(label)
  if(existsSync(dir))throw Error('Use a NEW SESSION. Existing data will not be overwritten.')
  const data = readProgress(file)
  const ledger = portable(data.ledger)
  mkdirSync(dirname(dir),{recursive:true})
  const stage = mkdtempSync(dir+'-import-')
  function put (key,value) {
    const path=join(stage,key)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,value,{mode:0o600,flag:'wx'})
  }
  try {
    const codes=[]
    for(const p of data.profiles){
      const code=randomBytes(8).toString('hex')
      p.recovery=hash(code)
      codes.push(p.username+' '+code)
    }
    put('private-codes.txt',codes.join('\n')+'\n')
    put('profiles.json',JSON.stringify(data.profiles))
    put(plugin+'/transfer.yml',YAML.stringify(ledger))
    for(const [group,[path,ext]] of Object.entries(groups)){
      for(const [id,base64] of data[group]){
        const bytes=Buffer.from(base64,'base64')
        put(path+'/'+id+ext,group==='playerdata'?relocate(bytes):bytes)
      }
    }
    renameSync(stage,dir)
  } finally { rmSync(stage,{recursive:true,force:true}) }
  console.log('Restored',data.playerdata.length,'players. Private one-use codes:',join(dir,'private-codes.txt'))
  console.log('Start with SESSION='+label+' bash startup.sh --lab 14')
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [, , action,label,file] = process.argv
  if (action === '--checkpoint') {
    if (session(dirname(label).split('/').pop()) !== label) throw Error('Unexpected Economy session path')
    checkpoint(label)
  } else if (!file?.endsWith('.tcsave') || !['--save','--load'].includes(action)) throw Error('Use --save or --load SESSION FILE.tcsave')
  else if(action==='--save')saveProgress(label,file)
  else loadProgress(label,file)
}
