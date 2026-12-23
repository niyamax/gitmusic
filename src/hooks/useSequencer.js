import { useCallback, useEffect, useRef, useState } from 'react'
import * as Tone from 'tone'
import { readStyle, withStyle } from '../music/styles'
import { tranceBpm } from '../music/trance'
import { useAudioEngine } from './useAudioEngine'

const idle = { activeCol: -1, activeNotes: [] }

export function useSequencer() {
    const engine = useAudioEngine()
    const session = useRef(null)
    const [style, setStyle] = useState(() => readStyle(new URLSearchParams(location.search).get('style')))
    const requested = useRef(style)
    function changeStyle(next) {
        requested.current = next
        setStyle(next)
        history.replaceState(null, '', withStyle(location.href, next))
    }
    const [status, setStatus] = useState('idle')
    const [frame, setFrame] = useState(idle)

    const cancel = useCallback(() => {
        const current = session.current
        session.current = null
        if (!current?.sequence) return
        current.sequence.dispose()
        const transport = Tone.getTransport()
        transport.stop()
        transport.position = 0
        engine.current?.stop()
    }, [engine])
    useEffect(() => cancel, [cancel])

    const stop = useCallback(() => {
        cancel()
        setStatus('idle')
        setFrame(idle)
    }, [cancel])

    const play = useCallback(async score => {
        if (!score.total || session.current) return
        const take = {}
        session.current = take
        setStatus('preparing')
        try {
            const audio = engine.current
            await Promise.all([Tone.start(), audio.ready()])
            if (session.current !== take) return
            // Lock one tempo for the take. Live style switches keep the same
            // beat and playhead, including when leaving or entering Trance.
            const bpm = requested.current === 'trance' ? tranceBpm : score.bpm
            const ratio = score.bpm / bpm
            const playback = ratio === 1 ? score : {
                ...score, bpm, steps: score.steps.map(step => ({
                    ...step, notes: step.notes.map(note => ({
                        ...note, delay: note.delay * ratio, duration: note.duration * ratio,
                    })),
                })),
            }
            const transport = Tone.getTransport()
            transport.bpm.value = bpm
            transport.swing = requested.current === 'trance' ? 0 : .06
            transport.swingSubdivision = '8n'
            audio.start(bpm)
            const draw = (time, activeCol, activeNotes, playingStyle) => {
                Tone.getDraw().schedule(() => {
                    if (session.current === take) setFrame({ activeCol, activeNotes, playingStyle, bpm })
                }, time)
            }
            take.sequence = new Tone.Sequence((time, index) => {
                // Sample the latest choice at the next unscheduled eighth. No
                // transport restart, extra sequence or rescheduling of past hits.
                const next = requested.current
                const { notes } = audio.perform(playback, index, next, time)
                // The clock never depends on there being a melody note.
                draw(time, score.steps[index].week, [], next)
                const rows = []
                for (const note of notes) {
                    rows.push(note.row)
                    draw(time + note.delay, score.steps[index].week, [...rows], next)
                }
            }, score.steps.map(step => step.index), '8n').start(0)
            transport.start()
            setStatus('playing')
            return true
        } catch (error) {
            if (session.current !== take) return
            console.error(error)
            stop()
            setStatus('error')
        }
    }, [engine, stop])

    return {
        ...frame, style, changeStyle, play, stop, status,
        isPlaying: status === 'playing' || status === 'preparing',
    }
}
