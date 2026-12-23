import { arrangeTrance } from './trance.js'
import { rhythmSection } from './rhythm.js'

// This order is also the keyboard shortcut order. IDs are part of shared URLs.
export const styles = [
    { id: 'piano', label: 'Felt piano' },
    { id: 'jazz', label: 'Lo-fi jazz' },
    { id: 'ambient', label: 'Ambient electronic', short: 'Ambient' },
    { id: 'classical', label: 'Minimal classical', short: 'Classical' },
    { id: 'chip', label: 'Chiptune' },
    { id: 'trance', label: 'Trance' },
]

export function readStyle(value) {
    return styles.find(style => style.id === value)?.id ?? 'piano'
}

export function withStyle(path, style) {
    const url = new URL(path, 'https://localhost')
    const selected = readStyle(style)
    if (selected === 'piano') url.searchParams.delete('style')
    else url.searchParams.set('style', selected)
    return url.pathname + url.search + url.hash
}

// The melody and chord changes are common to the ensemble. Only the lead
// drives the day lights. A rest can have a sustained chord beneath it.
export function arrangeStep(score, index, style, entering = false) {
    if (!score.total) return { notes: [], parts: [], drums: [] }
    const step = score.steps[index]
    const { chord, energy, expression, returning } = step
    const beat = index % 8
    const bar = Math.floor(index / 8)
    const into = index - chord.start
    const change = !into || entering
    const left = chord.length - into
    const last = bar === 15
    const reprise = bar >= 12 && !last
    const bridge = bar >= 8 && bar < 12
    const pickup = index === 94 || index === 95
    const [lower, middle, top] = chord.upper
    const tick = 30 / score.bpm
    const parts = []
    const drums = []
    const part = (voice, midi, velocity, length, offset = 0) => {
        parts.push({ voice, midi, velocity, duration: length * tick, delay: offset * tick })
    }
    const hit = (kind, velocity, offset = 0, midi = 60) => drums.push({ kind, velocity, midi, delay: offset * tick })
    const notes = step.notes.map((note, i) => {
        switch (style) {
            case 'jazz':
                return { ...note, delay: note.delay + (beat % 2 ? .136 : .05) * tick, duration: note.duration * .84 }
            case 'ambient':
                return { ...note, delay: note.delay + i * .05, duration: note.duration + .4 }
            case 'classical':
                return { ...note, velocity: Math.min(.91, note.velocity * 1.06), duration: note.duration * 1.09 }
            case 'chip':
                return { ...note, duration: note.duration * .73 }
            default:
                return note
        }
    })
    if (step.carried) {
        const voice = { piano: 'piano', jazz: 'keys', ambient: 'bell', classical: 'harp', chip: 'square', trance: 'tranceLead' }[style]
        const touch = last ? .52 : .39
        part(voice, step.carried.midi, touch * expression, step.carried.length * .91, .06)
    }
    if (style === 'trance') {
        arrangeTrance(step, entering, part, hit)
        return { notes, parts, drums }
    }
    const band = rhythmSection(score, step, style, entering, part, hit)
    const weight = (.38 + .15 * energy) * expression
    const groove = energy > 0 && !returning && !last
    const barEnd = bar % 4 === 3

    switch (style) {
        case 'jazz': {
            // Leave the melody's downbeats open. The bass anticipates the
            // next chord on its way out of a phrase.
            if (change || (beat === 3 && groove) || (beat === 6 && bar % 2 && groove)) {
                const off = change ? .06 : .19
                part('keys', lower, weight * .8, change ? 2.8 : .95, off)
                part('keys', middle, weight * .65, change ? 2.6 : .78, off + .045)
                if (change && !notes.length) part('keys', top, weight * .59, 2.5, off + .076)
            }
            break
        }
        case 'ambient':
            if (change) {
                for (const n of chord.upper) part('cloud', n, weight, left + .65)
                part('strings', chord.bass + 12, .36 * expression, left - .25)
            }
            if (!last && !notes.length && (beat === 1 || (beat === 5 && energy)))
                part('harp', beat === 1 ? middle : lower + 12, weight * .6, 2.6, .15)
            break
        case 'classical': {
            if (change) part('strings', chord.bass, weight * 1.45, left - .13)
            if (!last && (energy || !bridge)) {
                const up = [chord.bass, lower, middle, top, middle, lower, top, middle]
                const down = [chord.bass, middle, top, lower, middle, lower, top, middle]
                if (beat !== 7 || reprise) part('piano', (bar % 2 ? down : up)[beat],
                    weight * (beat % 2 ? .56 : .83), 1.63, .034)
                if (bar >= 4 && !notes.length && beat === 5) part('harp', top + 12, .26, 1.85, .04)
            } else if (change) {
                part('piano', lower, .32, 4, .09)
                part('harp', middle, .25, 3.3, .19)
            }
            break
        }
        case 'chip': {
            if (groove || change) {
                const run = bar % 2 ? [top, middle, lower, middle] : [lower, middle, top, middle]
                const length = reprise || energy > .7 ? 4 : 2
                run.slice(0, length).forEach((n, i) => part('pulse', n + 12, .24, .16, i * .81 / length))
            }
            break
        }
        default: {
            // Solo introduction, a bass answer on the repeat, then a sparse
            // bridge. Hold the final chord through the end of the bar.
            if (change) {
                if (!band) part('piano', chord.bass, weight * 1.1, Math.min(left, 4.8), .007)
                part('piano', lower, weight * .85, Math.min(left, 4.4), .093)
                if (band || last || bridge) part('piano', middle, weight * .7, Math.min(left, 4.1), .159)
                if (last) part('piano', top, .27, 4.6, .25)
            }
            if (last) break
            if (!band && !bridge && beat === 1) part('piano', middle, weight * .79, 2.68, .06)
            if (beat === 4 && !change && (!bridge || energy)) {
                part('piano', middle, weight * .67, 2.12, .07)
                if (band) part('piano', lower, weight * .63, 1.92, .124)
            }
            if (beat === 6 && !notes.length && !barEnd && !bridge) part('piano', top, weight * .63, 1.58, .05)
            if (bridge && change) part('strings', chord.bass + 12, .34 * expression, left - .2, .05)
            if (reprise && change) part('strings', lower, .27 * expression, Math.min(left, 6), .08)
            if (bridge && beat === 5 && !notes.length && !barEnd) part('piano', top, .24, 2.12, .09)
            if (pickup && !notes.length) part('piano', index === 94 ? lower : middle, .29, .86, .02)
        }
    }
    return { notes, parts, drums }
}
