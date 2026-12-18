import assert from 'node:assert/strict'
import test from 'node:test'
import {classroomGraphics} from '../src/classroomGraphics.mjs'

test('ChromeOS uses the light renderer regardless of CPU and touch capability', () => {
  for (const device of [{userAgent:'Mozilla/5.0 (X11; CrOS x86_64)'}, {userAgentData:{platform:'Chrome OS'}}]) {
    const prefs = classroomGraphics({...device, hardwareConcurrency:12, maxTouchPoints:10, deviceMemory:8})
    assert.equal(prefs.renderDistance,2)
    assert.equal(prefs.renderResolution,'1x')
    assert.equal(prefs.sunShadows,'off')
    assert.equal(prefs.animatedTextures,'off')
    assert.equal(prefs.renderEntities,true)
    assert.equal(prefs.disableBlockEntityTextures,false)
    assert.ok(!('volume' in prefs))
  }
})
test('weak devices scale down and capable desktops retain visual effects', () => {
  assert.equal(classroomGraphics({hardwareConcurrency:4}).renderDistance,2)
  assert.equal(classroomGraphics({deviceMemory:2}).renderDistance,2)
  assert.equal(classroomGraphics({},true).renderDistance,2)
  const desktop = classroomGraphics({userAgent:'Windows NT',hardwareConcurrency:8})
  assert.equal(desktop.renderDistance,4)
  assert.equal(desktop.animatedTextures,'smooth')
  assert.equal(desktop.sunShadows,'normal')
  assert.equal(desktop.autoSmoothness,true)
})
