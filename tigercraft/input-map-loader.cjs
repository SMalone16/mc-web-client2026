// Keep fixes scoped to the pinned upstream modules. Fail visibly on incompatible upgrades.
module.exports = function (source) {
  if (this.resourcePath.endsWith('physics.js')) {
    // A 49.9 ms timer wakeup can otherwise defer a whole step until ~100 ms.
    // Let a winter frame service the SAME accumulator. Never synthesize a tick
    // or change the simulation/network rate. The regular timer stays alive.
    const marker = '  bot.physics = obj'
    if (!source.includes(marker) || !source.includes('while (timeAccumulator >= physicsTimestep)') ||
        !source.includes('tickPhysics(now)') || !source.includes('function doPhysics ()'))
      throw Error('Review Mineflayer frame timing')
    return source.replace(marker, `  obj.flushWinterFrame = () => {
    if (doPhysicsTimer !== null && timeAccumulator + (performance.now() - lastPhysicsFrameTime) / 1000 >= physicsTimestep) doPhysics()
  }
  obj.winterStepTime = () => lastPhysicsFrameTime - (timeAccumulator - physicsTimestep) * 1000
  bot.physics = obj`)
  }
  if (this.resourcePath.endsWith('entities.js')) {
    // New player_input uses separate jump and shift flags.
    const start = source.indexOf('function dismount ()')
    const index = source.indexOf('jump: true', start)
    if (start < 0 || index < start || index - start > 350) throw Error('Review Mineflayer dismount')
    return source.slice(0, index) + source.slice(index).replace('jump: true', 'shift: true')
  }
  const inventory = this.resourcePath.endsWith('useMobile.ts')
  const before = inventory ? "return (\n    'ontouchstart' in window" : 'if (mapNumber) {'
  const after = inventory
    ? "if (window.matchMedia('(any-pointer: fine)').matches) return false\n  " + before
    : 'if (mapNumber != null) {'
  if (!source.includes(before)) throw Error('Review input/map compatibility for ' + this.resourcePath)
  return source.replace(before, after).replace('=> setIsMobile(e.matches)', '=> setIsMobile(detectMobile())')
}
