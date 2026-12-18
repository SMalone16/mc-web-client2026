// 1.21.11 classifies ores by their harvest restriction instead of their
// speed tag. Keep the original block's harvestTools, effects and hardness.
export function withMiningTags (digTime, bot) {
  return block => {
    const view = block?.material === 'incorrect_for_wooden_tool'
      ? Object.create(block, { material: { value: 'mineable/pickaxe' } })
      : block
    // Server enchantment components can carry a wrapped list of numeric IDs.
    const held = bot?.heldItem
    const helmet = bot?.inventory.slots[bot.getEquipmentDestSlot('head')]
    if (held?.enchants?.enchantments || helmet?.enchants?.enchantments) {
      const enchantments = [...enchantList(held, bot.registry), ...enchantList(helmet, bot.registry)]
      return view.digTime(held?.type ?? null, bot.game.gameMode === 'creative', ['water', 'flowing_water'].includes(bot._getBlockAtEyeLevel()?.name), !bot.entity.onGround, enchantments, bot.entity.effects)
    }
    return digTime(view)
  }
}

// Prismarine's component getters consult a map as well as the serialized list.
export function applyComponents (slot, components) {
  if (!components) return
  slot.components = components
  slot.componentMap = new Map(components.map(component => [component.type, component]))
}

export function wearInfo (slot) {
  const maxDurability = slot.componentMap?.get('max_damage')?.data ?? slot.maxDurability
  if (!Number.isInteger(maxDurability) || maxDurability < 1) return {}
  const used = slot.componentMap?.get('damage')?.data ?? slot.durabilityUsed ?? 0
  return { maxDurability, durability: Math.max(0, Math.min(maxDurability, maxDurability - used)) }
}

const sales = /^(?:General Store|Farm|Butcher|Sawmill|Mining Guild|Armory) - Sell$/
// These are server buttons. Predicting a chest pickup sends a changed stack
// and a carried item for an operation that never moves either. In 1.21.11
// those fields are optional hashed slots, not the old {present:false} format.
export function withSaleButtons (bot, normal, now = () => performance.now()) {
  let last = -Infinity; let previous
  return async action => {
    const win = bot.currentWindow
    if (!win || action.type !== 'click' || !sales.test(String(win.title))) return normal(action)
    const slot = action.slotIndex
    if (!Number.isInteger(slot) || slot < 0 || slot >= 54 || !win.slots[slot]) return
    if (!['normal', 'shift', 'double'].includes(action.mode) || !['left', 'right'].includes(action.button)) return
    // The UI suppresses the second mouseup and emits "double" instead.
    // Treat it as another sale. Never queue clicks across window changes.
    const time = now()
    if (previous === win && time - last < 60) return
    previous = win
    last = time
    bot._client.write('window_click', {
      windowId: win.id, stateId: bot._stateId ?? 0, slot,
      mouseButton: action.button === 'right' ? 1 : 0,
      mode: action.mode === 'shift' ? 1 : 0, changedSlots: [], cursorItem: null
    })
  }
}

// Only send predictions the 1.21.11 wire format can represent. Paper remains
// authoritative for stacks with components the client hasn't hashed.
export function clickPacket (packet) {
  const valid = item => item && item.itemCount > 0 && Number.isInteger(item.itemId) &&
    Array.isArray(item.components) && item.components.every(c => Number.isInteger(c.hash)) &&
    Array.isArray(item.removeComponents)
  return {
    ...packet,
    cursorItem: valid(packet.cursorItem) ? packet.cursorItem : null,
    changedSlots: (packet.changedSlots ?? []).filter(change => !change.item?.itemCount || valid(change.item))
      .map(change => (change.item?.itemCount ? change : { ...change, item: null }))
  }
}

export function enchantList (item, registry) {
  const raw = item?.enchants
  if (Array.isArray(raw)) return raw
  return (raw?.enchantments ?? []).map(e => ({ name: registry.enchantments[e.id]?.name, lvl: e.level }))
}
