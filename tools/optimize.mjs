// Turn the raw Blender exports in tools/.cache into small web assets in public/.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, textureCompress, meshopt, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs'

await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const C = 'tools/.cache', want = process.argv.slice(2), on = k => !want.length || want.includes(k)
const size = f => (statSync(f).size / 1e6).toFixed(2) + ' MB'

if (on('fish')) {
  mkdirSync('public/fish', { recursive: true })
  await Promise.all(readdirSync(`${C}/fish`).filter(f => f.endsWith('.glb')).map(async f => {
    const doc = await io.read(`${C}/fish/${f}`)
    for (const m of doc.getRoot().listMaterials()) m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null)
    await doc.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, quantizePosition: 16, quantizeTexcoord: 16 }))
    await io.write(`public/fish/${f}`, doc)
  }))
  await Promise.all(readdirSync(`${C}/fish`).filter(f => f.endsWith('.png')).map(f => {
    const n = f.replace('.png', '.webp'), s = sharp(`${C}/fish/${f}`)
    if (f.includes('-portrait')) return s.trim().resize({ width: 520, height: 390, fit: 'inside' }).webp({ quality: 86 }).toFile(`public/fish/${n}`)
    if (f.includes('-orm')) return s.removeAlpha().resize(1024).webp({ quality: 80 }).toFile(`public/fish/${n}`)
    if (f.includes('-normal')) return s.removeAlpha().webp({ quality: 88 }).toFile(`public/fish/${n}`)
    return s.webp({ quality: 88, alphaQuality: 80 }).toFile(`public/fish/${n}`)
  }))
}
for (const [kind, res] of [['rooms', 1024], ['props', 1024]]) {
  if (!on(kind)) continue
  for (const f of readdirSync(`${C}/${kind}`).filter(f => f.endsWith('.glb'))) {
    const doc = await io.read(`${C}/${kind}/${f}`)
    await doc.transform(dedup(), prune({ keepAttributes: true }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [res, res], quality: 80, slots: /^(?!baseColor).*/ }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: kind === 'rooms' ? [1536, 1536] : [res, res], quality: 84, slots: /^baseColor/ }),
      meshopt({ encoder: MeshoptEncoder, quantizeTexcoord: 16, quantizePosition: kind === 'rooms' ? 16 : 14 }))
    const out = kind === 'rooms' ? `public/rooms/${f.replace('.glb', '')}/room.glb` : `public/props/${f}`
    mkdirSync(out.replace(/\/[^/]*$/, ''), { recursive: true })
    await io.write(out, doc)
    console.log(out, size(out))
  }
}
if (on('ground')) {
  mkdirSync('public/ground', { recursive: true })
  for (const n of ['coast_sand_05', 'gravelly_sand', 'ganges_river_pebbles', 'coral_gravel', 'oak_wood_planks', 'rosewood_veneer1', 'brushed_concrete'])
    for (const k of ['diff', 'nor', 'arm']) if (existsSync(`${C}/textures/${n}_${k}.jpg`))
      await sharp(`${C}/textures/${n}_${k}.jpg`).resize(1024).webp({ quality: 82 }).toFile(`public/ground/${n}_${k}.webp`)
}
