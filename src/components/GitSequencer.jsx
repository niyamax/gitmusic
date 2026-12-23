import { useEffect, useRef, useState } from 'react'
import { format, parseISO } from 'date-fns'
import * as Tone from 'tone'
import { useProfile } from '../hooks/useProfile'
import { useSequencer } from '../hooks/useSequencer'
import { useCapture } from '../hooks/useCapture'
import { tranceBpm } from '../music/trance'
import { styles, withStyle } from '../music/styles'
import Calendar from './Calendar'
import './GitSequencer.css'

const names = { github: 'GitHub', gitlab: 'GitLab' }
const pad = n => String(n).padStart(2, '0')

function StylePicker({ style, onSelect }) {
    return (
        <div role="group" aria-label="Musical style" className="style-picker">
            {styles.map(({ id, label, short }, i) => (
                <button key={id} aria-label={label} aria-pressed={id === style}
                    aria-keyshortcuts={String(i + 1)} onClick={() => onSelect(id)}>
                    <kbd aria-hidden="true">[{i + 1}]</kbd>
                    <span className="full-name">{label}</span>
                    <span className="short-name">{short || label}</span>
                </button>
            ))}
        </div>
    )
}

function Readout({ profile, activeCol, styleLabel, bpm }) {
    if (!profile) return <div className="readout muted">52 weeks · 7 days</div>
    const { score, data } = profile
    const active = activeCol >= 0
    const days = data.weeks[active ? activeCol : 0].days
    const start = format(parseISO(days[0].date), active ? 'MMM d' : 'MMM yyyy')
    const end = format(parseISO(active ? days[6].date : data.weeks.at(-1).days[6].date), active ? 'MMM d' : 'MMM yyyy')
    const count = active ? score.totals[activeCol] : score.total
    return (
        <div className="readout">
            <span className="dates"><b>{active ? 'W' + pad(activeCol + 1) : '52w'}</b> {start} – {end}</span>
            <span className="amount">{count.toLocaleString('en-US')} {count === 1 ? 'contribution' : 'contributions'}</span>
            <span className="music">
                {active && <span className="live-style">{styleLabel} · </span>}
                {score.key} · {bpm ?? score.bpm} BPM
            </span>
        </div>
    )
}

export default function GitSequencer() {
    const { profile, loading, animation, error, initial, load } = useProfile()
    const [input, setInput] = useState(initial.username)
    const [source, setSource] = useState(initial.platform)
    const [message, setMessage] = useState('')
    const [embed, setEmbed] = useState(false)
    const { activeCol, activeNotes, play, stop, isPlaying, status, style, changeStyle, playingStyle, bpm } = useSequencer()
    const styleLabel = styles.find(s => s.id === (playingStyle || style)).label
    const { recording, canvasRef, startRecording, stopRecording, screenshot } =
        useCapture(profile, activeCol, activeNotes, styleLabel)
    const field = useRef(null)
    const request = useRef(0)
    const ready = Boolean(profile?.score.total)
    const changed = profile && (input.trim() !== profile.username || (source && source !== profile.platform))
    const styledPath = profile ? withStyle(profile.url, style) : ''
    const shareUrl = profile ? location.origin + styledPath : ''
    const embedCode = profile ? `<iframe title="Git Music" src="${location.origin}/embed${styledPath}" width="400" height="180" style="border:0;max-width:100%"></iframe>` : ''

    useEffect(() => {
        if (!message) return
        const timeout = setTimeout(() => setMessage(''), 2800)
        return () => clearTimeout(timeout)
    }, [message])

    function halt() {
        request.current++
        if (recording) stopRecording()
        stop()
    }

    async function fetchUser(name = input, provider = source) {
        const match = /^([^\s]+)(?:\s+(?:-p|--platform)\s+(github|gitlab))?$/i.exec(name.trim())
        if (!match) {
            setMessage('Enter a username, optionally followed by -p github or -p gitlab.')
            field.current.focus()
            return
        }
        halt()
        const id = request.current
        const platform = match[2]?.toLowerCase() || provider
        setInput(match[1])
        setSource(platform)
        setEmbed(false)
        setMessage('')
        field.current.blur()
        const unlocked = Tone.start().then(() => true, () => false)
        const result = await load(match[1], platform)
        if (result?.score.total && await unlocked && id === request.current) play(result.score)
    }

    function toggle() {
        if (isPlaying) halt()
        else if (ready) play(profile.score)
    }

    async function record() {
        if (recording) return halt()
        if (!ready || status === 'preparing') return
        try {
            if (!isPlaying) {
                const id = request.current
                const started = await play(profile.score)
                if (!started || id !== request.current) return
            }
            startRecording()
        } catch {
            setMessage('Recording is unavailable in this browser.')
        }
    }

    async function copy(value) {
        try {
            await navigator.clipboard.writeText(value)
        } catch {
            const tmp = document.createElement('textarea')
            tmp.value = value
            document.body.append(tmp)
            tmp.select()
            const copied = document.execCommand('copy')
            tmp.remove()
            if (!copied) return setMessage('Clipboard unavailable. Check browser permissions.')
        }
        setMessage(value === shareUrl ? 'Link copied.' : 'Embed code copied.')
    }

    useEffect(() => {
        function shortcut(e) {
            if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
            if (e.key === 'Escape') { halt(); setEmbed(false); return }
            if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return
            if (!e.shiftKey && /^[1-9]$/.test(e.key) && Number(e.key) <= styles.length) {
                const index = Number(e.key) - 1
                changeStyle(styles[index].id)
                e.target.closest('.style-picker')?.children[index].focus({ preventScroll: true })
                return
            }
            if (!ready) return
            if (e.code === 'Space') {
                if (e.target.tagName === 'BUTTON' && !e.target.matches('.transport, .style-picker [aria-pressed="true"]')) return
                e.preventDefault()
                toggle()
            } else if (e.code === 'KeyR') record()
            else if (e.code === 'KeyS') copy(shareUrl)
            else if (e.code === 'KeyP') screenshot()
        }
        window.addEventListener('keydown', shortcut)
        return () => window.removeEventListener('keydown', shortcut)
    })

    const feedback = message || error || (loading ? 'Fetching contributions…'
        : status === 'preparing' ? 'Preparing instruments…'
        : status === 'error' ? 'Could not start audio. Press Play to retry.'
        : profile && !ready ? 'No contributions in these 52 weeks.'
        : recording ? 'Recording…' : '')

    return (
        <main className="terminal">
            <header className="masthead">
                <h1><span className="ascii" aria-hidden="true">{
                    '  ♫     ♪\n▄ █ ▄ █ ▄ █\n█ █ █ █ █ █\n▀ ▀ ▀ ▀ ▀ ▀'
                }</span>GitMusic</h1>
                <p>Turn your GitHub or GitLab contributions into music.</p>
            </header>
            <form onSubmit={e => { e.preventDefault(); fetchUser() }} className="command">
                <label htmlFor="name"><b>$</b> gitmusic fetch</label>
                <input id="name" ref={field} aria-label="Username" placeholder="username"
                    spellCheck={false} autoCapitalize="none" autoComplete="off" maxLength={270}
                    disabled={recording} value={input} onChange={e => {
                        if (isPlaying || loading) halt()
                        setInput(e.target.value)
                    }} />
                <select aria-label="Platform" value={source} disabled={recording} onChange={e => setSource(e.target.value)}>
                    <option value="">Auto</option><option value="github">GitHub</option><option value="gitlab">GitLab</option>
                </select>
                <button className="fetch" disabled={recording || !input.trim()}>Fetch ↵</button>
            </form>
            <div className="response">
                {profile && <span className="identity">{changed ? 'Loaded ' : ''}{names[profile.platform]} <strong>@{profile.username}</strong></span>}
                <span role="status" className={error ? 'error' : ''}>{feedback}</span>
                {!loading && !profile && !feedback &&
                    <button className="example" onClick={() => fetchUser('niyamax', 'github')}>Try @niyamax ↗</button>}
            </div>
            <Calendar profile={profile} animation={animation} activeCol={activeCol} activeNotes={activeNotes} />
            <Readout profile={profile} activeCol={activeCol} styleLabel={styleLabel} bpm={bpm ?? (style === 'trance' ? tranceBpm : undefined)} />
            <StylePicker style={style} onSelect={changeStyle} />
            <div className="controls">
                <button className="primary transport" onClick={toggle} disabled={!ready || recording}>
                    <span aria-hidden="true">{isPlaying ? '■' : '▶'}</span> {isPlaying ? 'Stop' : 'Play'}
                </button>
                <button className={recording ? 'recording' : ''} onClick={record}
                    disabled={!ready || status === 'preparing'}>
                    <span aria-hidden="true" className="dot" />{recording ? 'End recording' : 'Record'}
                </button>
                <button className="link" onClick={() => copy(shareUrl)} disabled={!ready}>Copy link</button>
                <button onClick={() => setEmbed(!embed)} disabled={!ready}
                    aria-expanded={embed} aria-controls="embed-code">Embed</button>
            </div>
            <div id="embed-code" hidden={!embed}>
                <textarea aria-label="Embed code" readOnly onFocus={e => e.target.select()} value={embedCode}/>
                <button onClick={() => copy(embedCode)}>Copy code</button>
            </div>
            <footer>
                <span><kbd>Space</kbd> Play / stop</span><span><kbd>1–{styles.length}</kbd> Style</span><span><kbd>R</kbd> Record</span>
                <span><kbd>S</kbd> Copy link</span><span><kbd>Esc</kbd> Stop</span>
            </footer>
            <canvas ref={canvasRef} hidden />
        </main>
    )
}
