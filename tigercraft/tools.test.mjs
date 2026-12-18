import assert from 'node:assert/strict'
import test from 'node:test'
import {createRequire} from 'node:module'
import {withMiningTags,applyComponents,wearInfo,withSaleButtons,clickPacket} from '../src/classroomTools.mjs'

const require=createRequire(import.meta.url)
const version='1.21.11', data=require('minecraft-data')(version)
const Block=require('prismarine-block')(version), Item=require('prismarine-item')(version)
const protocol=require('minecraft-protocol')
test('normal grounded mining preserves pickaxe tiers, axes, special effects and unbreakable blocks',()=>{
  function ms(blockName,tool,air=false,enchants=[]){
    const block=new Block(data.blocksByName[blockName].id,0,0)
    const before=block.material
    const time=withMiningTags(b=>b.digTime(data.itemsByName[tool]?.id,false,false,air,enchants))(block)
    assert.equal(block.material,before)
    return time
  }
  for(const name of ['iron_ore','copper_ore','redstone_ore']){
    assert.equal(ms(name,'iron_pickaxe'),750)
    assert.equal(ms(name,'diamond_pickaxe'),600)
    assert.ok(ms(name,'iron_pickaxe',true)>ms(name,'iron_pickaxe'))
    assert.ok(ms(name,'iron_pickaxe',false,[{name:'efficiency',lvl:3}])<750)
    assert.ok(ms(name,'iron_axe')>=15000)
  }
  assert.equal(ms('iron_ore','copper_pickaxe'),900)
  assert.equal(ms('redstone_ore','copper_pickaxe'),3000)
  assert.equal(ms('deepslate_iron_ore','iron_pickaxe'),1150)
  assert.equal(ms('oak_log','iron_axe'),500)
  assert.equal(ms('dirt','iron_shovel'),150)
  assert.equal(ms('bedrock','netherite_pickaxe'),Infinity)
})
test('tools and weapons get live remaining durability from server components',()=>{
  for(const name of ['iron_pickaxe','copper_axe','diamond_sword','bow','netherite_spear']){
    const item=new Item(data.itemsByName[name].id,1)
    assert.equal(wearInfo(item).durability,item.maxDurability)
    applyComponents(item,[{type:'damage',data:17}])
    assert.equal(wearInfo(item).durability,item.maxDurability-17)
    applyComponents(item,[{type:'max_damage',data:70},{type:'damage',data:9}])
    assert.deepEqual(wearInfo(item),{durability:61,maxDurability:70})
  }
  assert.deepEqual(wearInfo(new Item(data.itemsByName.dirt.id,1)),{})
})
test('20 shoppers hammer sell buttons with valid 1.21.11 packets and no predicted pickups',async ()=>{
  const encoder=protocol.createSerializer({state:'play',isServer:false,version})
  const decoder=protocol.createDeserializer({state:'play',isServer:true,version})
  let count=0
  for(let i=0;i<20;i++){
    let time=0, normal=0
    const win={id:7,title:i%2?'Mining Guild - Sell':'General Store - Sell',slots:[{type:123}]}
    const bot={currentWindow:win,_stateId:51,_client:{write(name,params){
      const packet=decoder.parsePacketBuffer(encoder.createPacketBuffer({name,params})).data
      assert.equal(packet.name,'window_click')
      assert.equal(packet.params.windowId,7)
      assert.equal(packet.params.stateId,51)
      assert.equal(packet.params.slot,0)
      assert.equal(packet.params.mode,time===120?1:0)
      assert.equal(packet.params.mouseButton,time===60?1:0)
      assert.deepEqual(packet.params.changedSlots,[])
      assert.ok(packet.params.cursorItem==null)
      count++
    }}}
    const send=withSaleButtons(bot,()=>normal++,()=>time)
    for(;time<1000;time++)await send({type:'click',button:time===60?'right':'left',slotIndex:0,mode:time===120?'shift':time%120===0?'double':'normal'})
    assert.equal(normal,0)
    win.title='Chest'
    await send({type:'click',mode:'normal',slotIndex:0,button:'left'})
    assert.equal(normal,1)
  }
  assert.equal(count,340)
})

test('legacy empty cursor and unpredicted item components cannot break 1.21.11 serialization',()=>{
  const encoder=protocol.createSerializer({state:'play',isServer:false,version})
  const params=clickPacket({windowId:7,stateId:4,slot:2,mode:6,mouseButton:0,cursorItem:{present:false},
    changedSlots:[{location:1,item:{itemCount:0}},{location:2,item:{itemCount:1,itemId:941,components:[{type:'damage',data:1}],removeComponents:[]}}]})
  assert.equal(params.cursorItem,null)
  assert.deepEqual(params.changedSlots,[{location:1,item:null}])
  assert.ok(encoder.createPacketBuffer({name:'window_click',params}).length)
})
test('modern enchanted tools keep damage and their mining bonus',()=>{
  const tool=new Item(data.itemsByName.iron_pickaxe.id,1)
  applyComponents(tool,[{type:'damage',data:20},{type:'enchantments',data:{enchantments:[{id:data.enchantmentsByName.efficiency.id,level:3}]}}])
  const bot={heldItem:tool,registry:data,inventory:{slots:[]},getEquipmentDestSlot:()=>5,game:{gameMode:'survival'},entity:{onGround:true},_getBlockAtEyeLevel:()=>null}
  assert.equal(wearInfo(tool).durability,230)
  assert.equal(withMiningTags(()=>Infinity,bot)(new Block(data.blocksByName.iron_ore.id,0,0)),300)
})
