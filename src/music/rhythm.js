// The bass and drummer play the same pulse. Keep the first statement light,
// build a backbeat on its repeat, give the bridge space, and land together.
export function rhythmSection(score, step, style, entering, part, hit) {
    const { index, chord, energy, returning, climax } = step
    const beat = index % 8
    const bar = Math.floor(index / 8)
    const bridge = bar >= 8 && bar < 12
    const final = bar === 15
    const reprise = bar >= 12 && !final
    const change = index === chord.start || entering
    const jazz = style === 'jazz'
    const chip = style === 'chip'
    const piano = style === 'piano'
    const band = jazz || chip || (piano && (reprise || (bar >= 4 && bar < 8)))
    const strong = climax || reprise
    const groove = energy > 0 && !returning && !final
    const next = score.steps[(chord.start + chord.length) % score.steps.length].chord.bass
    const remaining = chord.start + chord.length - index
    // A short fall or a semitone pickup into the next chord, with enough
    // time for the fingers to lift before the downbeat.
    const pickup = remaining === 1 && groove && (jazz || strong) && bar % 4 !== 3
    const push = (score.pocket[bar % 8] - .5) * .038
    const bass = (pitch, touch, length, delay) => {
        part('bass', pitch, touch, Math.min(length, remaining - .1), Math.max(.004, delay + push))
    }
    if (band && change && (energy || !bridge || final)) {
        bass(chord.bass, final ? .46 : .53 + .21 * energy, final ? 4.4 : 2.85, .031)
    } else if (band && groove && !bridge) {
        if (pickup) {
            bass(next + (next < chord.bass ? 1 : -1), .35 + .08 * energy, .56, jazz ? .14 : .045)
        } else if (beat === 4 && (jazz || chip || strong || energy > .47)) {
            const alternate = chord.upper[0] - 12
            bass(alternate < 32 ? alternate + 12 : alternate, .44 + .1 * energy, 1.85, .037)
        } else if (beat === 3 && (chip || jazz) && energy > .69 && bar % 2) {
            bass(chord.bass + 12, .29, .48, .12)
        }
    }
    if (!groove) return band

    const weight = .68 + .32 * energy
    if (style === 'ambient') {
        // Let the cymbal bloom into the next section. Leave silence between pulses.
        if (beat === 0 && (bar % 2 === 0 || strong)) hit('frame', .32 * weight, .026, 53)
        if (beat === 5 && strong) hit('muted', .21 * weight, .09, 57)
        if (bar % 4 === 3 && beat === 4) hit('swell', .23 * weight)
    } else if (style === 'classical') {
        // Put the drum in the octave nearest the sampled B-flat and tune it
        // to the sounding bass. Reserve the triangle for phrase accents.
        const root = chord.bass + 12 * Math.round((46 - chord.bass) / 12)
        if (beat === 0 && (bar % 4 === 0 || strong)) hit('timpani', .47 * weight, .015, root)
        if (beat === 4 && (bar === 6 || bar === 12 || bar === 14)) hit('triangle', .22 * weight, .043)
    } else if (piano && band) {
        if (!beat || (beat === 4 && strong)) hit('cajon', .48 * weight, .019, 56)
        if (beat === 6 || (beat === 2 && reprise)) hit('tap', .24 * weight, .057 + push)
        if (beat === 7 || (beat === 3 && strong)) hit('shaker', .14 * weight, .105 + push)
    } else if (chip) {
        if (beat % 4 === 0) hit('kick', .58 * weight)
        if (!bridge && beat % 4 === 2) hit('snare', .38 * weight, .015)
        if (!bridge && beat % 2) {
            hit('hat', .23 * weight)
            if (beat === 7 && strong) hit('hat', .15 * weight, .5)
        }
    } else if (jazz) {
        if (bridge) {
            if (!beat) hit('kick', .35 * weight, .012)
            if (beat === 4) hit('ride', .2, .03)
            return band
        }
        const swing = .14 + push
        if (beat % 4 === 0) {
            const velocity = (beat ? .53 : .68) * weight
            hit(velocity >= .55 ? 'thump' : 'kick', velocity, .012)
            if (bar >= 4 || climax) hit('ride', .25 * weight, .02)
        }
        if (beat === 5 && (climax || (reprise && bar % 2))) hit('kick', .36 * weight, swing)
        if (beat === 2 || beat === 6) {
            const open = strong || (bar % 2 && beat === 6)
            hit(open ? 'snare' : 'rim', (beat === 2 ? .4 : .46) * weight, .06 + push)
            if (beat === 6) hit('pedal', .22 * weight, .022)
        }
        if ((beat === 1 || beat === 5) && energy > .56) hit('ghost', .16 * weight, .53 + push)
        if (beat % 2) hit('hat', (beat === 3 || beat === 7 ? .31 : .21) * weight, swing)
    }
    return band
}
