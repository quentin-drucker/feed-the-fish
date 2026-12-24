// Photograph the real scenes for the pickers: node tools/thumbs.mjs <dev server url> <path to playwright-core>
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import sharp from 'sharp'
const [url = 'http://localhost:5199/', pw = 'playwright-core'] = process.argv.slice(2), { chromium } = createRequire(import.meta.url)(pw)
mkdirSync('public/ui', { recursive: true })
const jobs = [...[0, 1, 2, 3, 4].map(i => ({ out: `scene-${i}`, i, v: { a: .38, p: 1.44, r: 2.15 } })), ...[['library', .2], ['cabin', .3], ['loft', .45], ['clinic', .85]].map(([id, hour]) => ({ out: 'room-' + id, i: 0, room: { id, hour, lamps: id === 'clinic' ? .8 : 1 }, v: { a: .8, p: 1.42, r: 4.1 } })),
  ...['river', 'stone', 'reef', 'wreck', 'bare'].map(style => ({ out: 'scape-' + style, i: 0, scape: { style, ground: style === 'reef' ? 'coral' : style === 'wreck' ? 'pebble' : 'sand' }, v: { a: .12, p: 1.48, r: 1.15 }, few: 1 }))]
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
await Promise.all([0, 1, 2].map(async w => {
  const p = await b.newPage({ viewport: { width: 1120, height: 630 } }); await p.goto(url); await p.waitForFunction(() => document.body.classList.contains('ready'))
  await p.addStyleTag({ content: '#ui{display:none}' })
  for (const j of jobs.filter((_, i) => i % 3 === w)) {
    await p.evaluate(async j => { const s = structuredClone(Object.values((await import('/src/state.js')).SETTINGS)[j.i]); Object.assign(s.room, j.room); Object.assign(s.scape, j.scape); if (j.few) for (const k in s.fish) s.fish[k].n = k === 'neon-tetra' && j.scape.style !== 'reef' ? 16 : 0; s.lens.drift = false; await app.become(s); app.rig.go(j.v) }, j)
    await p.waitForTimeout(3500); await sharp(await p.screenshot()).resize(640).webp({ quality: 80 }).toFile(`public/ui/${j.out}.webp`)
  }
}))
await b.close()
