// Works the longer sounds out away from the picture, so nothing stutters.
import * as synth from './synth.js'
onmessage = ({ data: [id, make, args] }) => { const out = [].concat(make === 'ONCE' ? synth.ONCE[args[0]](args[1], Math.random) : synth[make](...args)); postMessage([id, out], out.map(x => x.buffer)) }
