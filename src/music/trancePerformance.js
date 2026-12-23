import * as Tone from 'tone'
import { tranceBpm } from './trance.js'

const eighth = 30 / tranceBpm
const previewPath = '/__gitmusic'
const stemPreview = import.meta.env.DEV && import.meta.env.VITE_GITMUSIC_TRANCE_STEMS
    && new URLSearchParams(location.search).get('trance') === 'stems'

const wrapPitch = (pitch, root) => ((pitch - root + 6) % 12 + 12) % 12 - 6

export function createTrancePerformance(own, bus) {
    if (!stemPreview) return null

    const context = Tone.getContext()
    const active = new Set()
    const output = own(new Tone.Gain(.54)).connect(bus)
    const backing = own(new Tone.Filter(7500, 'lowpass')).connect(output)
    const pad = own(new Tone.Filter(3650, 'lowpass')).connect(output)
    const lead = own(new Tone.PingPongDelay({ delayTime: 45 / tranceBpm, feedback: .24, wet: .19 })).connect(output)
    let bank
    let clips
    let loading

    async function load() {
        [bank, clips] = await Promise.all([
            Tone.ToneAudioBuffer.load(previewPath + '/trance-performance.mp3'),
            fetch(previewPath + '/trance-performance.json').then(response => {
                if (!response.ok) throw new Error('The local Trance stem pack is unavailable.')
                return response.json()
            }),
        ])
        const layers = ['groove', 'grooveFill', 'drop', 'dropFill', 'roll', 'bass', 'bassDrop', 'major', 'minor', 'strings', 'lead']
        if (!layers.every(name => clips[name]?.length)) throw new Error('The local Trance stem pack is incomplete.')
    }

    function ready() {
        loading ??= load().catch(error => { loading = null; throw error })
        return loading
    }

    function playClip(target, clip, time, { gain, rate = 1, skip = 0, hold, attack = .004, tail = .025 }) {
        const [, offset, length] = clip
        const duration = Math.min((length - skip) / rate, hold + tail)
        if (duration <= .01) return

        const source = context.createBufferSource()
        const envelope = context.createGain()
        source.buffer = bank
        source.playbackRate.value = rate
        source.connect(envelope)
        Tone.connect(envelope, target)

        const end = time + duration
        const release = Math.max(time, Math.min(time + hold, end - .008))
        envelope.gain.setValueAtTime(0, time)
        envelope.gain.linearRampToValueAtTime(gain, Math.min(time + attack, release))
        envelope.gain.setValueAtTime(gain, release)
        envelope.gain.linearRampToValueAtTime(0, end)
        active.add(source)
        source.onended = () => {
            source.disconnect()
            envelope.disconnect()
            active.delete(source)
        }
        source.start(time, offset + skip)
        source.stop(end)
    }

    function pitched(target, name, midi, time, options, interval = (a, b) => a - b) {
        const clip = clips[name].reduce((best, take) =>
            Math.abs(interval(midi, take[0])) < Math.abs(interval(midi, best[0])) ? take : best)
        playClip(target, clip, time, { ...options, rate: 2 ** (interval(midi, clip[0]) / 12) })
    }

    function perform(score, index, entering, time) {
        const step = score.steps[index]
        const { chord } = step
        const bar = Math.floor(index / 8)
        const beat = index % 8
        const breakdown = bar >= 8 && bar < 12
        const drop = bar >= 12 && bar < 15
        const ending = bar === 15
        const chordChange = index === chord.start || entering
        const tick = 30 / score.bpm

        const drumBeat = index % 16
        const drumEntry = entering || drumBeat === 0 || ending && beat === 0
        if (breakdown && bar >= 10 && (entering || index === 80)) {
            const elapsed = index - 80
            playClip(backing, clips.roll[0], time, {
                gain: .25, rate: eighth / tick, skip: (16 + elapsed) * eighth, hold: (16 - elapsed) * tick,
            })
        } else if (!breakdown && drumEntry && (!ending || beat < 2)) {
            const name = ending ? 'groove' : drop ? (bar === 14 ? 'dropFill' : 'drop')
                : bar % 4 >= 2 ? 'grooveFill' : 'groove'
            const length = ending ? 2 - beat : bar === 14 ? 8 - beat : 16 - drumBeat
            playClip(backing, clips[name][0], time, {
                gain: drop ? .62 : bar < 2 ? .36 : .49,
                rate: eighth / tick, skip: (ending ? beat : drumBeat) * eighth, hold: length * tick,
            })
        }

        const chordLeft = chord.start + chord.length - index
        if (!breakdown && !ending) {
            // In a slower take, keep the recorded bass in tune. The next
            // beat starts the matching slice of the same hardware performance.
            const nativeTempo = score.bpm === tranceBpm
            if (chordChange || !nativeTempo && beat % 2 === 0) {
                const midi = 33 + ((chord.bass - 33) % 12 + 12) % 12
                const name = drop ? 'bassDrop' : 'bass'
                const clip = clips[name].find(take => take[0] === midi)
                playClip(backing, clip, time, {
                    gain: drop ? .81 : .66, skip: beat * eighth,
                    hold: Math.min(chordLeft, nativeTempo ? 8 : 2) * eighth - .016,
                })
            }
        }

        if (chordChange) {
            const inversion = chord.symbol.includes('/')
            const root = inversion ? score.tonic : chord.bass + 24
            const quality = chord.symbol.includes('m') && !chord.symbol.includes('maj') ? 'minor' : 'major'
            if (chord.symbol.endsWith('sus')) {
                pitched(pad, 'strings', chord.upper[0] + 12, time,
                    { gain: .43, hold: chordLeft * tick, attack: .08, tail: .16 })
            } else {
                pitched(pad, quality, root, time, {
                    gain: breakdown ? .77 : drop ? .66 : .48,
                    hold: chordLeft * tick, attack: .065, tail: .18,
                }, wrapPitch)
            }
        }

        if (step.carried) {
            pitched(lead, 'lead', step.carried.midi, time + .06 * tick,
                { gain: .30 * step.expression, hold: step.carried.length * .91 * tick, tail: .19 })
        }
        for (const note of step.notes) {
            pitched(lead, 'lead', note.midi, time + note.delay, {
                gain: .92 * note.velocity, hold: note.duration, attack: .012, tail: .23,
            })
        }
        return { notes: step.notes }
    }

    return {
        ready,
        perform,
        start(bpm) { lead.delayTime.value = 45 / bpm },
        stop(time) {
            for (const source of active) source.stop(time + .13)
        },
    }
}
