import { useState, useEffect, useCallback, useRef } from 'react'
import { fetchContributions } from '../services/contributions'
import { readStyle, withStyle } from '../music/styles'
import { compose } from '../music/score'
import { decodeCalendar, encodeCalendar } from '../music/snapshot'

const providers = ['github', 'gitlab']
const valid = /^[a-z0-9_][a-z0-9_.-]{0,254}$/i

function arrange(username, platform, data) {
    const score = compose(data, username, platform)
    const path = '/' + encodeURIComponent(username) + '?platform=' + platform
    const url = path + '#' + encodeCalendar(data)
    return { username, platform, data, score, path, url }
}

async function resolveProfile(username, platform, snapshot) {
    if (!valid.test(username)) throw new Error('Enter a GitHub or GitLab username.')
    if (snapshot) {
        try {
            return arrange(username, platform || 'github', decodeCalendar(snapshot))
        } catch {
            throw new Error('This take is incomplete. Fetch the profile again.')
        }
    }
    const sources = platform ? [platform] : providers
    const results = await Promise.all(sources.map(source => fetchContributions(username, source)))
    const available = results.flatMap(({ data }, i) => data ? [arrange(username, sources[i], data)] : [])
    if (!available.length) {
        throw new Error(platform ? results[0].error : 'Could not load this profile. Check the name or try again.')
    }
    return available.sort((a, b) => b.score.total - a.score.total)[0]
}

export function useProfile(embed = false) {
    const [initial] = useState(() => {
        const params = new URLSearchParams(location.search)
        const source = params.get('platform')
        return {
            username: location.pathname.split('/')[embed ? 2 : 1] || params.get('user') || '',
            platform: providers.includes(source) ? source : embed ? 'github' : '',
            snapshot: location.hash.slice(1),
        }
    })
    const [state, setState] = useState({ loading: Boolean(initial.username) })
    const request = useRef(0)
    const load = useCallback(async (username, platform, snapshot) => {
        const id = ++request.current
        const animate = !embed && !snapshot && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        setState({ loading: true, animation: animate ? id : undefined })
        try {
            // The original grid sweep runs concurrently with a live lookup.
            // Failed requests reject immediately, even during the sweep.
            const [profile] = await Promise.all([
                resolveProfile(username, platform, snapshot),
                animate && new Promise(resolve => setTimeout(resolve, 3000)),
            ])
            if (request.current !== id) return
            setState({ profile })
            if (!embed && !snapshot) {
                const style = readStyle(new URLSearchParams(location.search).get('style'))
                history.replaceState(null, '', withStyle(profile.path, style))
            }
            return profile
        } catch (error) {
            if (request.current === id) setState({ error: error.message })
        }
    }, [embed])

    useEffect(() => {
        // Defer the initial fetch until after the StrictMode mount check.
        const timer = setTimeout(() => {
            if (initial.username || embed) load(initial.username, initial.platform, initial.snapshot)
        }, 0)
        return () => { clearTimeout(timer); request.current = 0 }
    }, [initial, load, embed])

    return { ...state, initial, load }
}
