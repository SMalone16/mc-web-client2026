// One-time repair for the already served Lab 19 build from ee2d0d5.
// The gateway serves dist on every request. Leave live sockets and Paper alone.
import { readFileSync, writeFileSync, readdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { Script } from 'node:vm'

const dir = 'dist/static/js'
const html = readFileSync('dist/index.html', 'utf8')
const files = readdirSync(dir).filter(f => /^index\.[\w-]+\.js$/.test(f) && html.includes(f))
if (files.length !== 1) throw Error('Expected one active TigerCraft bundle. No change made.')
const path = join(dir, files[0])
const source = readFileSync(path, 'utf8')
const marker = '/* winter-single-channel */'
// Restrict this to the specific login call, including both channel list shapes.
const call = /([\w$]+)\.call\(([\w$]+),"minecraft:register",("function"==typeof [\w$]+\.spoofControlState\?\[([\w$]+),([\w$]+),([\w$]+)\]:\[\4,\6\])\)/g
const matches = [...source.matchAll(call)]
if (source.includes(marker) || source.includes('registerWinterChannels(') && !matches.length) {
  console.log('Already repaired. Reload the stuck game tab.')
} else {
  if (matches.length !== 1) throw Error('Unrecognized bundle. No change made. Use the regular client rebuild.')
  const [old, writer, client, names, winter, runners, santa] = matches[0]
  for (const [key, name] of [[winter,'winter'], [runners,'runners'], [santa,'santa']]) {
    if (!source.includes(key + '="pawling:' + name + '"')) throw Error('Unexpected channels. No change made.')
  }
  const replacement = marker + '(' + names + ').forEach(function(winterName){' + writer + '.call(' + client + ',"minecraft:register",[winterName])})'
  const fixed = source.replace(old, () => replacement)
  new Script(fixed)
  const tmp = path + '.winter-' + process.pid
  writeFileSync(tmp, fixed, { flag: 'wx' })
  renameSync(tmp, path)
  console.log('Repaired the live TigerCraft client. Hard-refresh only stuck game tabs.')
}
