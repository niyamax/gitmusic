// A year becomes eight gestures in the opening two bars. Work in relative
// pitches first so different profiles do more than transpose the same tune.
function fold(value, next) {
    return Math.imul(value ^ next, 16777619) >>> 0
}

// A stable fraction for choosing between equally playable variations.
function fraction(seed, slot) {
    let n = Math.imul(seed ^ (slot + 1), 0x9e3779b1)
    n = Math.imul(n ^ (n >>> 16), 0x85ebca6b)
    n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

export function readPattern(weeks, identity) {
    let calendar = 2166136261
    const windows = Array.from({ length: 8 }, (_, i) => {
        const days = weeks.slice(Math.floor(i * 6.5), Math.floor((i + 1) * 6.5)).flatMap(w => w.days)
        let mass = 0, moment = 0, starts = 0, active = 0, run = 0, longest = 0
        days.forEach(({ count }, d) => {
            calendar = fold(calendar, count)
            const weight = Math.log1p(count)
            mass += weight
            moment += weight * d / (days.length - 1)
            if (count && !run) starts++
            run = count ? run + 1 : 0
            longest = Math.max(longest, run)
            if (count) active++
        })
        return { mass, center: mass ? moment / mass : .5, starts, active, longest }
    })
    const max = Math.max(1, ...windows.map(w => w.mass))
    // Counts in chronological order dominate. The account separates otherwise
    // identical calendars, including very sparse profiles.
    const seed = fold(calendar, identity)
    const gestures = windows.map((w, i) => ({
        height: w.mass / max,
        syncopation: w.center + .35 * w.starts / Math.max(1, w.active),
        connected: w.longest / Math.max(1, w.active),
        detail: fraction(calendar, i) * .66 + fraction(seed, i) * .34,
    }))
    return { gestures, seed, calendar }
}

// Eighth-note onsets for half a hook. A held note gives each bar a
// recognizable accent. The two bars can lean into different beats.
const cells = [
    [0, 2, 3, 6], [0, 1, 4, 6], [0, 3, 4, 7], [1, 2, 5, 6],
    [0, 3, 5, 7], [1, 3, 4, 6], [2, 3, 4, 7], [0, 1, 3, 6],
    [0, 2, 5, 7], [1, 2, 4, 7], [0, 1, 2, 5], [1, 3, 6, 7],
]
function rhythm(pattern, bar) {
    const { gestures, seed } = pattern
    const i = bar * 4
    const lead = gestures[i].syncopation + gestures[i + 1].detail
    const hold = gestures[i + 2].connected + gestures[i + 3].height
    const index = Math.floor(lead * 6 + hold * 4 + fraction(seed, 8 + bar) * 9) % cells.length
    return cells[index].map(t => t + 8 * bar)
}

const scale = [-1, 0, 2, 4, 5, 7, 9, 11, 12, 14, 16]
const tones = {
    Cmaj9: [0, 4, 7, 11], 'C/E': [0, 4, 7], 'C/G': [0, 4, 7],
    Fmaj9: [0, 4, 5, 9], Am7: [0, 4, 7, 9], Em7: [2, 4, 7, 11],
    Dm9: [0, 2, 5, 9], G7: [2, 5, 7, 11], Gsus: [0, 2, 5, 7], Cadd9: [0, 4, 7],
}

// Score a whole two-bar line, keeping several possible routes to the next
// chord. Short passing notes can leave the harmony. Long notes must land.
// A leap wants a step back, and the top line needs space above the voicing.
function phrase(pattern, times, changes, targets, salt, end, previous) {
    let options = [{ pitches: [], cost: 0 }]
    for (const [i, t] of times.entries()) {
        const length = (times[i + 1] ?? 16) - t
        const chord = tones[changes[Math.floor(t / 8)]]
        const next = []
        for (const { pitches, cost } of options) {
            const last = pitches.at(-1) ?? previous
            const before = pitches.at(-2)
            for (const p of scale) {
                const strong = chord.includes((p + 12) % 12)
                if (length >= 3 && !strong) continue
                if (i === times.length - 1 && !end.includes(p)) continue
                const distance = last === undefined ? 0 : Math.abs(p - last)
                if (distance > 7 || (i && !distance)) continue
                const leap = Math.abs(last - before) >= 5
                const recovered = (last - before) * (p - last) < 0 && distance <= 3
                const penalty = Math.abs(p - targets[i]) * .45
                    + (strong ? 0 : t % 2 === 0 || length > 1 ? 1.55 : .22)
                    + (distance > 4 ? (distance - 4) * .61 : 0)
                    + (leap && !recovered ? 1.95 : 0)
                    + (p === before && pitches.at(-3) === last ? 2.9 : 0)
                    + (p < 2 ? 1 : 0)
                    + fraction(pattern.seed, salt + i * 19 + p) * 1.05
                next.push({ pitches: [...pitches, p], cost: cost + penalty })
            }
        }
        // Keep a route for each possible landing even near the cadence.
        next.sort((a, b) => a.cost - b.cost)
        const seen = new Map()
        options = next.filter(({ pitches }) => {
            const pair = pitches.slice(-2).join(',')
            const count = seen.get(pair) || 0
            if (count >= 3) return false
            seen.set(pair, count + 1)
            return true
        }).slice(0, 60)
    }
    for (const line of options) {
        const span = Math.max(...line.pitches) - Math.min(...line.pitches)
        line.cost += Math.max(0, 7 - span) * 1.4 + Math.max(0, span - 12)
    }
    options.sort((a, b) => a.cost - b.cost)
    const finalists = options.filter(line => line.cost <= options[0].cost + 2.8)
    const chosen = finalists[Math.floor(fraction(pattern.seed, salt + 199) * finalists.length)]
    return times.map((at, i) => [at, chosen.pitches[i], Math.min(4, (times[i + 1] ?? 16) - at)])
}

export function writeMelody(pattern, progression) {
    const { gestures, seed } = pattern
    const times = [...rhythm(pattern, 0), ...rhythm(pattern, 1)]
    const high = gestures.slice(0, 4).reduce((sum, g) => sum + g.height, 0) >=
        gestures.slice(4).reduce((sum, g) => sum + g.height, 0)
    const arc = high ? [5, 8, 12, 10, 7, 5, 3, 5] : [4, 7, 5, 4, 7, 10, 12, 8]
    const targets = gestures.map((g, i) =>
        arc[i] + (g.height - .5) * 4 + (g.detail - .5) * 12 + (fraction(seed, 33 + i) - .5) * 6)
    const hook = phrase(pattern, times, progression.slice(0, 2), targets, 120, [4, 7, 12])
    // Reuse the hook's rhythm in the answer; send the second answer
    // higher and lengthen the breath before the bridge.
    const replyTimes = [...times.slice(0, 4), 8, 11, 12]
    const answer = (bar, lift) => {
        const hints = hook.slice(0, 4).map(([, pitch]) => pitch + (lift ? 2 : -1))
        const target = [...hints, ...(lift ? [11, 9, 11] : [7, 5, 3])]
        return phrase(pattern, replyTimes, progression.slice(bar, bar + 2), target,
            300 * bar, lift ? [7, 11, 14] : [2, 7], hook.at(-1)[1])
    }
    const bridge = phrase(pattern, [0, 3, 4, 7, 8, 11, 13, 14], progression.slice(8, 10),
        [12, 14, 16, 14, 11, 7, 5, 7].map((p, i) => p + 4 * (gestures[7 - i].detail - .5)),
        3100, [7, 11, 14])
    const ending = hook.at(-1)[1] >= 7
        ? [[0, 9, 2], [2, 7, 1], [3, 5, 1], [4, 7, 2], [6, 11, 2], [8, 12, 7]]
        : [[0, 5, 3], [3, 4, 1], [4, 2, 2], [6, -1, 2], [8, 0, 7]]
    return [hook, answer(2, false), hook, answer(6, true), bridge,
        [[0, 12, 3], [3, 9, 1], [4, 7, 3], [8, 5, 2], [10, 4, 2], [12, 2, 3]], hook, ending]
}
