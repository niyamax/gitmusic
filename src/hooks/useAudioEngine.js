import { useEffect, useRef } from 'react'
import * as Tone from 'tone'
import { kits } from '../music/kits'
import { arrangeStep, styles } from '../music/styles'
import { createTranceAudio } from '../music/tranceAudio'
import { createTrancePerformance } from '../music/trancePerformance'
import { createRecordings } from '../music/recordings'

function createEngine() {
    const recordings = createRecordings()
    const nodes = []
    function own(node) {
        nodes.push(node)
        return node
    }
    const master = own(new Tone.Gain(1)).toDestination()
    // A soft ceiling catches brief attacks that get through the compressor.
    const ceiling = own(new Tone.WaveShaper(x => {
        const a = Math.abs(x)
        return a <= .6 ? x : Math.sign(x) * (.6 + .21 * Math.tanh((a - .6) / .21))
    }, 4097)).connect(master)
    const limiter = own(new Tone.Limiter(-4.5)).connect(ceiling)
    const trim = own(new Tone.Volume(3.5)).connect(limiter)
    const mix = own(new Tone.Compressor({
        threshold: -19, ratio: 2, attack: .024, release: .24,
    })).connect(trim)

    const buses = {}
    for (const { id } of styles) buses[id] = own(new Tone.Gain(0)).connect(mix)
    // One acoustic space for every instrument. Both the early reflection
    // and the diffuse tail survive a change of arrangement. Keep sub-bass dry.
    const room = own(new Tone.Reverb({ decay: 1.86, preDelay: .022, wet: 1 })).connect(mix)
    const air = own(new Tone.Filter(5900, 'lowpass')).connect(room)
    const send = own(new Tone.Filter(145, 'highpass')).connect(air)
    const early = own(new Tone.Delay(.019)).connect(own(new Tone.Gain(.18)).connect(mix))
    send.connect(early)
    function inRoom(source, amount) {
        source.connect(own(new Tone.Gain(amount)).connect(send))
    }
    const roomAmounts = { piano: .49, ambient: .24, trance: .15 }
    for (const [name, bus] of Object.entries(buses)) inRoom(bus, roomAmounts[name] ?? .34)

    const felt = own(new Tone.Filter(1660, 'lowpass', -12)).connect(buses.piano)
    const lowKeys = own(new Tone.Filter(395, 'lowpass', -12)).connect(felt)
    const damper = own(new Tone.Filter(1300, 'lowpass')).connect(felt)
    const tape = own(new Tone.Filter(2450, 'lowpass', -12)).connect(buses.jazz)
    const jazz = own(new Tone.Chorus({ frequency: .54, delayTime: 3.1, depth: .16, wet: .16 }))
        .connect(tape).start()
    // Ambient adds a tempo-locked reflection on top of the same room.
    const space = own(new Tone.Filter(3900, 'lowpass')).connect(buses.ambient)
    const echo = own(new Tone.PingPongDelay({ delayTime: .45, feedback: .32, wet: .25 })).connect(space)
    const kit = own(new Tone.Filter(6500, 'lowpass')).connect(mix)
    const hats = own(new Tone.Panner(-.17)).connect(kit)
    const ride = own(new Tone.Panner(.2)).connect(kit)
    const bassBody = own(new Tone.Filter({ type: 'peaking', frequency: 460, Q: .85, gain: 2.5 })).connect(mix)
    const bass = own(new Tone.Filter(2450, 'lowpass')).connect(bassBody)
    const feltBass = own(new Tone.Filter(780, 'lowpass')).connect(bassBody)
    inRoom(kit, .41)
    inRoom(bassBody, .23)

    // A sampled attack gives the chip voice the same physical onset as
    // the piano. Keep a short, filtered pulse underneath for the retro edge.
    const chipFilter = own(new Tone.Filter(3000, 'lowpass')).connect(buses.chip)
    const pulse = own(new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'pulse', width: .36 },
        envelope: { attack: .006, decay: .074, sustain: .35, release: .055 },
    })).connect(chipFilter)
    pulse.volume.value = -28

    const trance = createTranceAudio(own, buses.trance)
    const performance = createTrancePerformance(own, buses.trance)
    const tranceTexture = own(new Tone.Filter(2350, 'lowpass')).connect(buses.trance)
    const tranceDrums = {
        center: buses.trance,
        left: own(new Tone.Panner(-.25)).connect(buses.trance),
        right: own(new Tone.Panner(.25)).connect(buses.trance),
    }
    const leads = { piano: 'piano', jazz: 'keys', ambient: 'bell', classical: 'piano', chip: 'square', trance: 'tranceLead' }
    const levels = { piano: 1, jazz: .94, classical: 1.12, ambient: .88, chip: .96, trance: .87 }
    let current
    function changeStyle(style, time) {
        if (current === 'trance') {
            trance.stop(time)
            performance?.stop(time)
        }
        for (const [name, bus] of Object.entries(buses)) {
            bus.gain.cancelAndHoldAtTime(time)
            bus.gain.linearRampToValueAtTime(name === style ? levels[style] : 0, time + (name === style ? .008 : .18))
        }
        current = style
    }

    function playVoice(voice, event, time) {
        const { midi, velocity: v, duration } = event
        const start = time + event.delay
        const strike = recordings.strike
        switch (voice) {
            case 'piano': {
                if (current === 'piano') {
                    const lead = event.row !== undefined
                    const target = midi < 46 ? lowKeys : felt
                    const touch = .23 + v * .5
                    const gain = (lead ? .55 : .4) * touch
                    const medium = midi >= 48 ? Math.max(0, v - .6) * 1.2 : 0
                    const hold = duration * 1.08
                    // Keep the soft hammer layer even on accents. Let a little
                    // of the medium layer through as the melody leans in.
                    strike(target, 'grand', 'grand2', midi, gain * (1 - medium), start, hold, 1.95, .01)
                    if (medium > 0) {
                        strike(target, 'grand', 'grand3', midi, gain * medium, start, hold, 1.95, .01)
                    }
                    if (lead && duration > .34) {
                        strike(damper, 'details', 'release', midi, .011 * v, start + hold, .135, .24)
                    }
                    break
                }
                const target = buses.classical
                const touch = Math.min(v, .66) + Math.max(0, v - .66) * .47
                const gain = .47 * touch ** 1.12
                const tail = event.row !== undefined && duration < .34 ? 1.33 : 1.82
                // Blend adjacent recorded touches around each velocity
                // boundary so a small accent doesn't suddenly change timbre.
                const high = midi >= 56 && v > .72
                const blend = midi < 48 ? 0 : Math.max(0, Math.min(1, (v - (high ? .75 : .56)) / .1))
                if (blend < 1) strike(target, 'grand', high ? 'grand3' : 'grand2', midi,
                    gain * Math.cos(blend * Math.PI / 2), start, duration, tail, .004)
                if (blend > 0) strike(target, 'grand', high ? 'grand4' : 'grand3', midi,
                    gain * Math.sin(blend * Math.PI / 2), start, duration, tail, .004)
                break
            }
            case 'keys':
                strike(jazz, 'rhythm', 'upright', midi, .58 * v, start, duration, 1.15)
                break
            case 'bass': {
                const take = (takes.get('bass') || 0) % 2 + 1
                takes.set('bass', take)
                const soft = current === 'piano'
                const accented = !soft && v >= .64 && midi <= 42
                const layer = accented ? 'accent' : 'bass'
                const target = soft ? feltBass : bass
                strike(target, 'rhythm', layer + take, midi, (soft ? .37 : .56) * v, start, duration, .74)
                break
            }
            case 'strings':
                strike(buses[current], 'chamber', 'cello', midi, (current === 'piano' ? .27 : .37) * v,
                    start, duration, .86, .13)
                break
            case 'harp':
                strike(current === 'ambient' ? echo : buses.classical,
                    'details', 'harp', midi, .5 * v, start, duration, 1.12)
                break
            case 'bell':
                strike(echo, 'chamber', 'vibes', midi, .51 * v, start, duration, 1.65)
                strike(space, 'grand', 'grand2', midi, .23 * v, start, duration * .65, 1.25)
                break
            case 'cloud':
                strike(space, 'chamber', 'bow', midi, .185 * v, start, duration, 1.35, .29)
                break
            case 'square':
                strike(chipFilter, 'grand', 'grand3', midi, .59 * v, start, duration * .85, .58)
                pulse.triggerAttackRelease(Tone.Frequency(midi, 'midi').toNote(), duration, start, v)
                break
            case 'pulse':
                strike(chipFilter, 'details', 'harp', midi, .44 * v, start, duration, .27)
                pulse.triggerAttackRelease(Tone.Frequency(midi, 'midi').toNote(), duration, start, v * .72)
                break
            case 'tranceBow':
                strike(tranceTexture, 'chamber', 'cello', midi, .30 * v, start, duration, .54, .09)
                break
            case 'trancePluck':
                strike(tranceTexture, 'details', 'harp', midi, .17 * v, start, duration, .28, .009)
                trance.play(voice, event, start)
                break
            case 'tranceLead':
            case 'trancePad':
            case 'tranceBass':
                trance.play(voice, event, start)
        }
    }

    const takes = new Map()
    const drumOutputs = { center: kit, left: hats, right: ride }
    function drum({ kind, velocity, delay, midi }, time) {
        const sound = kits[current][kind]
        const take = (takes.get(sound) || 0) % sound.takes + 1
        takes.set(sound, take)
        if (current === 'trance' && kind === 'kick') trance.kick(time + delay)
        const outputs = current === 'trance' ? tranceDrums : drumOutputs
        recordings.strike(outputs[sound.pan], sound.bank, sound.sample + take, midi,
            velocity * sound.gain, time + delay, sound.sustain, .48)
    }

    return {
        ready: () => Promise.all([recordings.ready(), performance?.ready()]),
        start(bpm) {
            current = null
            takes.clear()
            echo.delayTime.value = 45 / bpm
            trance.start(bpm, Tone.now())
            performance?.start(bpm)
            master.gain.cancelScheduledValues(Tone.now())
            master.gain.rampTo(1, .035)
        },
        perform(score, index, style, time) {
            const entering = style !== current
            if (entering) changeStyle(style, time)
            if (style === 'trance' && performance) return performance.perform(score, index, entering, time)
            const { notes, parts, drums } = arrangeStep(score, index, style, entering)
            if (!index) takes.clear()
            for (const hit of drums) drum(hit, time)
            for (const event of parts) playVoice(event.voice, event, time)
            for (const event of notes) playVoice(leads[style], event, time)
            return { notes }
        },
        stop() {
            const now = Tone.immediate()
            master.gain.cancelScheduledValues(now)
            master.gain.linearRampTo(0, .07, now)
            recordings.stop()
            pulse.releaseAll(now)
            trance.stop(now)
            performance?.stop(now)
        },
        dispose() {
            recordings.stop()
            performance?.stop(Tone.immediate())
            nodes.reverse().forEach(node => node.dispose())
        },
    }
}

export function useAudioEngine() {
    const engine = useRef(null)
    useEffect(() => {
        const instance = createEngine()
        engine.current = instance
        return () => {
            engine.current = null
            instance.dispose()
        }
    }, [])
    return engine
}
