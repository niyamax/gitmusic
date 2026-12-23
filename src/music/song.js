import { writeMelody } from './melody.js'

// Harmonic forms, in movable C. Pitches and rhythms come from the calendar.
const forms = [
    ['Cmaj9', 'Am7', 'Fmaj9', 'G7', 'Cmaj9', 'Am7', 'Dm9', 'Em7'],
    ['Fmaj9', 'C/E', 'Am7', 'G7', 'Fmaj9', 'C/E', 'Dm9', 'G7'],
    ['Am7', 'C/G', 'Fmaj9', 'G7', 'Am7', 'C/G', 'Dm9', 'G7'],
]

// Bass and three upper voices, independently voiced to keep common tones
// while the bass moves. A slash chord changes the bass under the same triad.
const chords = {
    Cmaj9: [-24, -5, -1, 4],
    'C/E': [-20, -5, 0, 4],
    'C/G': [-17, -8, 0, 4],
    Am7: [-15, -8, -5, 0],
    Em7: [-20, -5, -1, 2],
    Fmaj9: [-19, -3, 0, 4],
    Dm9: [-22, -7, 0, 4],
    Gsus: [-17, -10, 0, 5],
    G7: [-17, -10, -1, 5],
    Cadd9: [-24, -5, 2, 4],
}

export function leadSheet(formIndex, tonic, pattern) {
    const changes = forms[formIndex]
    const progression = [...changes, 'Am7', 'Em7', 'Fmaj9', 'Gsus',
        ...changes.slice(0, 2), 'Dm9', 'Cadd9']
    const phrases = writeMelody(pattern, progression)
    const notes = new Map()
    phrases.forEach((phrase, section) => {
        for (const [at, pitch, length] of phrase) {
            notes.set(16 * section + at, { midi: tonic + pitch, length })
        }
    })

    // Split the dominant bars for a suspension and a final ii–V–I.
    const harmony = progression.flatMap((name, bar) => {
        const split = bar === 11 || bar === 14
        return (split ? [name, 'G7'] : [name]).map((symbol, half) => {
            const [bass, ...upper] = chords[symbol].map(n => n + tonic)
            return { symbol, bass, upper, start: bar * 8 + half * 4, length: split ? 4 : 8 }
        })
    })
    return { notes, harmony, motif: phrases[0].map(([, n]) => n + tonic) }
}
