import * as Tone from 'tone'

export function createTranceAudio(own, bus) {
    const duck = own(new Tone.Gain(1)).connect(bus)
    const delay = own(new Tone.PingPongDelay({ delayTime: .34, feedback: .31, wet: .25 })).connect(duck)
    const width = own(new Tone.Chorus({ frequency: .38, delayTime: 4.3, depth: .58, wet: .45 }))
        .connect(duck).start()
    const leadFilter = own(new Tone.Filter(2260, 'lowpass', -12)).connect(delay)
    const padFilter = own(new Tone.Filter(1740, 'lowpass', -12)).connect(width)

    const lead = own(new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 3, spread: 13 },
        envelope: { attack: .039, decay: .3, sustain: .52, release: .4 },
    })).connect(leadFilter)
    const pluck = own(new Tone.PolySynth(Tone.MonoSynth, {
        oscillator: { type: 'sawtooth' },
        filter: { type: 'lowpass', rolloff: -12, Q: .6 },
        envelope: { attack: .009, decay: .22, sustain: .08, release: .29 },
        filterEnvelope: { attack: .007, decay: .14, sustain: .11, release: .20, baseFrequency: 560, octaves: 2.1 },
    })).connect(delay)
    const pad = own(new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 3, spread: 38 },
        envelope: { attack: .22, decay: .53, sustain: .48, release: .66 },
    })).connect(padFilter)
    const bass = own(new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        filter: { type: 'lowpass', rolloff: -24, Q: .35 },
        envelope: { attack: .009, decay: .16, sustain: .49, release: .061 },
        filterEnvelope: { attack: .008, decay: .14, sustain: .2, release: .065, baseFrequency: 100, octaves: 2.2 },
    })).connect(bus)

    lead.volume.value = -22
    pluck.volume.value = -25
    pad.volume.value = -24
    bass.volume.value = -18
    const voices = { tranceLead: lead, trancePluck: pluck, trancePad: pad, tranceBass: bass }
    let recovery = .23

    return {
        start(bpm, time) {
            delay.delayTime.value = 45 / bpm
            recovery = 29 / bpm
            duck.gain.cancelScheduledValues(time)
            duck.gain.setValueAtTime(1, time)
        },
        kick(time) {
            duck.gain.setValueAtTime(1, time)
            duck.gain.linearRampToValueAtTime(.40, time + .008)
            duck.gain.linearRampToValueAtTime(.52, time + recovery * .38)
            duck.gain.linearRampToValueAtTime(1, time + recovery)
        },
        play(voice, { midi, duration, velocity }, time) {
            voices[voice]?.triggerAttackRelease(Tone.Frequency(midi, 'midi').toNote(), duration, time, velocity)
        },
        stop(time) {
            lead.releaseAll(time)
            pluck.releaseAll(time)
            pad.releaseAll(time)
            bass.triggerRelease(time)
        },
    }
}
