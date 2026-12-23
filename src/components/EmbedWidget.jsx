import { useEffect, useRef } from 'react'
import { useProfile } from '../hooks/useProfile'
import { useSequencer } from '../hooks/useSequencer'
import { styles, withStyle } from '../music/styles'
import Calendar from './Calendar'
import './EmbedWidget.css'

export default function EmbedWidget() {
    const { profile, loading, error } = useProfile(true)
    const { isPlaying, activeCol, activeNotes, play, stop, status, style } = useSequencer()
    const ref = useRef(null)
    const hideLink = ['true', '1'].includes(new URLSearchParams(location.search).get('hideLink'))
    useEffect(() => {
        const box = ref.current
        const observer = new ResizeObserver(() => {
            window.parent.postMessage({ type: 'gitmusic-resize', height: box.scrollHeight }, '*')
        })
        observer.observe(box)
        return () => observer.disconnect()
    }, [])
    return (
        <section className="widget" ref={ref}>
            <header><strong>GitMusic</strong> {profile && '@' + profile.username + ' · ' + styles.find(s => s.id === style).label}</header>
            {loading || error ? <p role="status">{error || 'Loading…'}</p> : profile && <>
                <Calendar compact profile={profile} activeCol={activeCol} activeNotes={activeNotes} />
                <div className="widget-actions">
                    <button className="primary" disabled={!profile.score.total}
                        onClick={() => isPlaying ? stop() : play(profile.score)}>
                        {!profile.score.total ? 'No activity' : isPlaying ? '■ Stop' : '▶ Play'}
                    </button>
                    {status === 'error' && <span>Retry playback</span>}
                    {!hideLink && <a href={withStyle(profile.url, style)} target="_blank" rel="noopener noreferrer">Open GitMusic ↗</a>}
                </div>
            </>}
        </section>
    )
}
