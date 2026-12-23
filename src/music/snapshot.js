// A share freezes only the displayed calendar. The URL fragment stays client
// side and does not need a save API. Each varint carries both count and level.
import { addDays, format, parseISO } from 'date-fns'

export function encodeCalendar({ weeks }) {
    const bytes = []
    for (const { days } of weeks) {
        for (const { count, level } of days) {
            let n = count * 5 + level
            while (n >= 128) {
                bytes.push(n % 128 + 128)
                n = Math.floor(n / 128)
            }
            bytes.push(n)
        }
    }
    return ['v1', weeks[0].days[0].date, btoa(String.fromCharCode(...bytes))
        .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')].join('.')
}

export function decodeCalendar(fragment) {
    const match = /^v1\.(\d{4}-\d\d-\d\d)\.([\w-]{1,2430})$/.exec(fragment)
    if (!match) throw new Error('Invalid score')
    const start = parseISO(match[1])
    const bytes = atob(match[2].replaceAll('-', '+').replaceAll('_', '/'))
    let cursor = 0
    function readDay(offset) {
        let n = 0
        let shift = 0
        let byte
        do {
            if (cursor >= bytes.length || shift > 28) throw new Error('Invalid day')
            byte = bytes.charCodeAt(cursor++)
            n += (byte & 127) * 2 ** shift
            shift += 7
        } while (byte >= 128)
        return { date: format(addDays(start, offset), 'yyyy-MM-dd'), count: Math.floor(n / 5), level: n % 5 }
    }
    const weeks = Array.from({ length: 52 }, (_, w) => ({
        days: Array.from({ length: 7 }, (_, d) => readDay(w * 7 + d)),
    }))
    if (cursor !== bytes.length) throw new Error('Invalid length')
    return { weeks }
}
