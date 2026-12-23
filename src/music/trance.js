// Commit history supplies the melody and harmony. The rhythm keeps its
// four-on-the-floor pulse through quiet weeks so the dance groove can settle.
export const tranceBpm = 132

export function arrangeTrance(step, entering, part, hit) {
    const { index, chord, energy, expression } = step
    const bar = Math.floor(index / 8)
    const beat = index % 8
    const breakdown = bar >= 8 && bar < 12
    const drop = bar >= 12 && bar < 15
    const ending = bar === 15
    const chordLeft = chord.start + chord.length - index
    const bass = 33 + ((chord.bass - 33) % 12 + 12) % 12
    const lift = .77 + .23 * energy

    if (index === chord.start || entering) {
        for (const pitch of chord.upper) {
            part('trancePad', pitch + 12, (drop ? .46 : breakdown ? .28 : .27) * expression, chordLeft)
        }
        if (breakdown) {
            part('tranceBow', chord.upper[0], .41 * expression, Math.min(chordLeft, 6), .02)
        }
    }

    if (ending) {
        if (beat === 0) {
            hit('kick', .76)
            part('tranceBass', bass, .61, 2.6, .26)
        }
        return
    }

    if (breakdown) {
        if (bar === 11 && beat === 0) hit('rise', .56)
        if (bar === 11 && beat >= 4) {
            hit('clap', .32 + .075 * (beat - 4))
            if (beat >= 6) hit('closed', .44, .5)
        }
    } else {
        if (beat % 2 === 0) {
            hit('kick', .87 + .1 * energy)
            if (beat % 4 === 2 && (bar > 0 || beat === 6)) hit('clap', .54 * lift, .019)
        } else {
            part('tranceBass', bass, (drop ? .87 : .65) * lift, .78, .045)
            if (bar > 0) hit('open', .41 * lift, .024)
            if (drop) hit('closed', .27 * lift, .51)
        }
        if (bar > 1 && (beat % 2 === 0 || drop)) hit('closed', .24 * lift, .52)
    }

    const openSpace = !step.notes.length && beat % 2 === 1
    const arpeggiate = breakdown ? beat === 3 || (beat === 7 && bar < 11)
        : drop ? beat !== 6 && (openSpace || beat % 4 === 1)
        : openSpace || (bar >= 3 && beat === 4)
    if (arpeggiate) {
        const up = [0, 2, 1, 2]
        const arp = (beat + (bar % 2 ? 1 : 0)) % up.length
        const pitch = chord.upper[up[arp]] + (drop && beat % 4 === 3 ? 24 : 12)
        part('trancePluck', pitch, (step.notes.length ? .32 : .53) * expression, .54, .038)
        if (drop && !step.notes.length && beat % 4 === 3) {
            part('trancePluck', chord.upper[up[(arp + 1) % 4]] + 12, .29, .34, .53)
        }
    }
}
