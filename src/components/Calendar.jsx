import { memo } from 'react'
import { format, parseISO } from 'date-fns'

const empty = Array.from({ length: 52 }, () => ({ days: Array(7).fill(null) }))

const Column = memo(function Column({ week, active, notes, column }) {
    return (
        <div style={column == null ? undefined : { '--column': column }}
            className={active ? 'week current' : 'week'}>
            {week.days.map((day, row) => (
                <span key={row} style={column == null ? undefined : { '--row': row }}
                    title={day ? day.date + ' · ' + day.count + (day.count === 1 ? ' contribution' : ' contributions') : undefined}
                    className={'cell level-' + (day?.level || 0) + (notes?.includes(row) ? ' sounding' : '')} />
            ))}
        </div>
    )
})

const Months = memo(function Months({ weeks }) {
    return (
        <div className="months">
            {weeks.map(({ days }, index) => {
                if (!days[0]) return null
                const date = parseISO(days[0].date)
                // Label the first Sunday of each month. Reserve room on the
                // right for the final partial month without adding grid tracks.
                if (date.getDate() > 7) return null
                const column = Math.min(index + 1, 51)
                return <span key={index} style={{ gridColumn: column + ' / span 2' }}>{format(date, 'MMM')}</span>
            })}
        </div>
    )
})

export default function Calendar({ profile, animation, activeCol, activeNotes, compact = false }) {
    const weeks = profile?.data.weeks || empty
    const description = profile ? profile.score.total + ' contributions over 52 weeks by ' + profile.username : 'Empty calendar'
    return (
        <div className="calendar" role="img" aria-label={description}>
            {!compact && <Months weeks={weeks} />}
            <div key={animation ?? 'calendar'} className={animation ? 'grid loading' : 'grid'}>
                {weeks.map((week, i) => <Column key={i} week={week} column={animation ? i : null}
                    active={activeCol === i} notes={activeCol === i ? activeNotes : null} />)}
            </div>
        </div>
    )
}
