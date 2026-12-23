import { readPattern } from './melody.js'
import { leadSheet } from './song.js'

const keys = [['C', 60], ['D', 62], ['B♭', 58], ['F', 65], ['E♭', 63], ['A', 57], ['D♭', 61]]
const dynamics = [.78, .74, .84, .7, .87, .81, .9, .8, .93, .74, .6, .68, 1, .94, .88, .7]

// Fit thirteen ordered calendar columns into four bars. Stretch a column
// by at most one eighth either side of its usual 2–3 eighths. Prefer to
// place the written attacks on real contributions and gaps under held notes.
function mapQuarter(weights, melody, start) {
    let paths = new Map([[0, { cost: 0, columns: [] }]])
    weights.forEach((energy, week) => {
        const next = new Map()
        for (const [from, path] of paths) {
            for (let span = 1; span <= 4; span++) {
                const end = from + span
                if (end > 32) break
                const drift = end - (week + 1) * 32 / 13
                if (Math.abs(drift) > 2) continue
                let cost = path.cost + drift ** 2 * .36 + (span - 2.46) ** 2 * .23
                for (let i = from; i < end; i++) {
                    const note = melody.get(start + i)
                    if (note) cost += energy ? -.75 * energy : 4 + note.length
                }
                if (!next.has(end) || cost < next.get(end).cost) {
                    next.set(end, { cost, columns: path.columns.concat(Array(span).fill(week)) })
                }
            }
        }
        paths = next
    })
    return paths.get(32).columns
}

export function compose({ weeks }, username, platform) {
    const totals = weeks.map(w => w.days.reduce((sum, day) => sum + day.count, 0))
    const total = totals.reduce((a, b) => a + b, 0)
    const bpm = Math.min(110, 80 + Math.floor(total / 50))
    const peak = Math.max(...totals)
    const peakIndex = totals.indexOf(peak)
    const strength = totals.map(count => peak ? Math.log1p(count) / Math.log1p(peak) : 0)
    const byDay = Array(7).fill(0)
    const activity = weeks.map(({ days }) => days.map((day, row) => {
        byDay[row] += day.count
        return { ...day, row }
    }).filter(d => d.count > 0).sort((a, b) => b.count - a.count || a.row - b.row))

    const accents = byDay.map((_, i) => i).sort((a, b) => byDay[b] - byDay[a] || a - b)
    const [key, tonic] = keys[accents[0]]
    const signature = [...(platform + username.toLowerCase())].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0)
    const pattern = readPattern(weeks, signature)
    const formIndex = (activity[peakIndex][0]?.row ?? 0) % 3
    const { notes, harmony, motif } = leadSheet(formIndex, tonic, pattern)
    const columns = [0, 1, 2, 3].flatMap(q =>
        mapQuarter(strength.slice(q * 13, q * 13 + 13), notes, q * 32).map(i => q * 13 + i))
    const tick = 30 / bpm
    const peakHasAttack = columns.some((week, i) => week === peakIndex && notes.has(i))
    const peakStart = columns.indexOf(peakIndex)
    const strikes = Array(52).fill(0)
    const steps = columns.map((week, index) => {
        const bar = Math.floor(index / 8)
        const beat = index % 8
        const energy = strength[week]
        const chord = harmony.find(c => index >= c.start && index < c.start + c.length)
        const dayList = activity[week]
        // If the busiest week lands under a held note, let its strongest
        // day sound a lower chord tone without interrupting the top line.
        const answer = !peakHasAttack && index === peakStart && index % 32 >= 16 && index < 120
        const melody = answer ? { midi: chord.upper[1], length: 2 } : notes.get(index)
        const expression = dynamics[bar]
        const returning = week >= 3 && energy > 0 && !totals.slice(week - 3, week).some(Boolean)
        const climax = peak > 0 && week === peakIndex
        const events = []
        if (dayList.length && melody) {
            const { midi, length } = melody
            const day = dayList[strikes[week]++ % dayList.length]
            const touch = (.53 + day.level * .035 + energy * .16) * expression
            const velocity = Math.min(.88, touch + (length >= 3 ? .085 : -.03) + (climax ? .05 : 0))
            const breath = ((signature + index * 13 + day.row * 7) % 17) / 1000
            const delay = breath + (beat % 2 ? .014 : .004) + (returning ? .025 : 0)
            const duration = (length - (length === 1 ? .25 : .13)) * tick
            events.push({ row: day.row, midi, velocity, duration, delay })
            // Leave the hook exposed the first time. A lower response
            // joins the sustained notes of the final refrain.
            if ((climax || (bar >= 12 && length >= 3 && energy > .45)) && dayList.length > 1) {
                const lower = chord.upper.filter(n => n <= midi - 3).at(-1)
                const second = dayList.find(d => d.row !== day.row)
                if (lower) events.push({ row: second.row, midi: lower, velocity: velocity * .53, duration, delay: delay + .038 })
            }
        }
        // The ensemble can carry the refrain over missing weeks. Keep the
        // bridge spacious and never assign a light to a zero-count day.
        const carried = melody && !dayList.length && (bar % 4 < 2 && bar < 8 || bar >= 12)
            ? { midi: melody.midi, length: melody.length } : null
        return { index, week, chord, energy, expression, climax, returning, carried, notes: events }
    })
    const pocket = pattern.gestures.map(g => g.detail)
    return { steps, totals, total, bpm, key: key + ' major', motif, peakIndex, tonic, pocket }
}
