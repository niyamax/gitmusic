import * as Tone from 'tone'

// Each clip in the index is [root MIDI pitch, offset, duration]. The sample
// banks are local so a performance never changes timbre on a CDN timeout.
export function createRecordings() {
    const context = Tone.getContext()
    const active = new Set()
    let dampBass
    let loading
    let clips
    let buffers

    async function load() {
        const base = '/instruments/'
        const [index, grand, rhythm, chamber, details, percussion, trance] = await Promise.all([
            fetch(base + 'index.json').then(response => response.json()),
            ...['grand', 'rhythm', 'chamber', 'details', 'percussion', 'trance'].map(name => Tone.ToneAudioBuffer.load(base + name + '.mp3')),
        ])
        clips = index
        buffers = { grand, rhythm, chamber, details, percussion, trance }
    }

    function ready() {
        // Reuse decoded instruments for subsequent plays. Retry a failed load on Play.
        loading ??= load().catch(error => { loading = null; throw error })
        return loading
    }

    function strike(target, bank, instrument, midi, gain, time, duration, tail, attack = .002) {
        const [root, offset, length] = clips[instrument].reduce((best, clip) =>
            Math.abs(clip[0] - midi) < Math.abs(best[0] - midi) ? clip : best)
        const rate = 2 ** ((midi - root) / 12)
        // A new pluck damps the previous string before it muddies the bass.
        const bass = instrument.startsWith('bass') || instrument.startsWith('accent')
        if (bass) dampBass?.(time)
        const source = context.createBufferSource()
        const volume = context.createGain()
        source.buffer = buffers[bank]
        source.playbackRate.value = rate
        source.connect(volume)
        Tone.connect(volume, target)

        // Independently damp each strike so a repeated pitch never releases
        // an earlier note. Stop before the next clip even when pitch-shifted.
        const end = time + Math.min(length / rate, duration + tail)
        const release = Math.min(time + duration, end - .045)
        volume.gain.setValueAtTime(0, time)
        volume.gain.linearRampToValueAtTime(gain, Math.min(time + attack, release))
        volume.gain.setValueAtTime(gain, release)
        volume.gain.exponentialRampToValueAtTime(.00001, end)
        if (bass) {
            dampBass = at => {
                if (at >= end - .06 || !active.has(source)) return
                const current = at < release ? gain : gain * (.00001 / gain) ** ((at - release) / (end - release))
                volume.gain.cancelScheduledValues(at)
                volume.gain.setValueAtTime(current, at)
                volume.gain.exponentialRampToValueAtTime(.00001, at + .055)
                source.stop(at + .056)
            }
        }
        source.onended = () => {
            source.disconnect()
            volume.disconnect()
            active.delete(source)
        }
        active.add(source)
        source.start(time, offset)
        source.stop(end)
    }

    function stop() {
        const end = context.currentTime + .085
        for (const source of active) source.stop(end)
        active.clear()
        dampBass = null
    }

    return { ready, strike, stop }
}
