import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kits } from '../src/music/kits.js'
import { compose } from '../src/music/score.js'
import { arrangeStep, styles, readStyle, withStyle } from '../src/music/styles.js'
import { encodeCalendar, decodeCalendar } from '../src/music/snapshot.js'

function calendar(value) {
    return { weeks: Array.from({ length: 52 }, (_, w) => ({
        days: Array.from({ length: 7 }, (_, d) => {
            const count = value(w, d)
            const date = new Date(Date.UTC(2025, 11, 21 + w * 7 + d)).toISOString().slice(0, 10)
            return { date, count, level: Math.min(count, 4) }
        }),
    })) }
}

const dense = calendar((w, d) => (w + d) % 9 + 1)
const arrange = data => compose(data, 'niyamax', 'github')

test('replay and share preserve the same score and all 364 counts and levels', () => {
    const input = calendar((w, d) => w * d * 500)
    const snapshot = encodeCalendar(input)
    assert.match(snapshot, /^v1\.2025-12-21\.[\w-]+$/)
    const saved = decodeCalendar(snapshot)
    assert.deepEqual(saved, input)
    assert.deepEqual(arrange(saved), compose(input, 'NIYAMAX', 'github'))
    assert.throws(() => decodeCalendar(snapshot.slice(0, -3)))
    assert.throws(() => decodeCalendar(snapshot.replace('v1', 'v2')))
})

test('the theme returns in time, with a bridge and a closing ii–V–I', () => {
    const { steps, motif, tonic } = arrange(dense)
    assert.equal(steps.length, 128)
    assert.ok(motif.length >= 7)
    const phrase = at => steps.slice(at, at + 16).flatMap(({ notes }, i) =>
        notes.length ? [[i, notes[0].midi, notes[0].duration]] : [])
    assert.deepEqual(phrase(0).map(entry => entry[1]), motif)
    // The second phrase can add a pickup immediately after the hook.
    assert.deepEqual(phrase(32).slice(0, motif.length), phrase(0))
    assert.deepEqual(phrase(96), phrase(0))
    assert.notDeepEqual(phrase(64), phrase(0))
    assert.deepEqual([112, 116, 120].map(i => steps[i].chord.symbol), ['Dm9', 'G7', 'Cadd9'])
    assert.equal(steps[120].notes[0].midi % 12, tonic % 12)
    assert.ok(steps.slice(121).every(s => !s.notes.length))
})

test('all weeks advance in order, including rests, with a return after a six-week break', () => {
    const sample = calendar((w, d) => {
        if (w === 39) return [0, 1, 47, 20, 80, 32, 32][d]
        if (w === 31 || w === 38) return d === 5 ? 1 : 0
        return 0
    })
    const score = arrange(sample)
    assert.equal(score.peakIndex, 39)
    assert.deepEqual([...new Set(score.steps.map(s => s.week))], Array.from({ length: 52 }, (_, i) => i))
    for (const step of score.steps) {
        if (step.week >= 32 && step.week < 38) {
            assert.deepEqual(step.notes, [])
            assert.deepEqual(arrangeStep(score, step.index, 'piano').drums, [])
        }
        if (step.week === 38) assert.ok(step.returning)
    }
    assert.ok(score.steps.some(s => s.week === 39 && s.notes.length))
    const downbeat = arrangeStep(score, 96, 'piano')
    assert.ok(downbeat.parts.some(p => p.voice === 'bass'))
    assert.ok(downbeat.drums.some(hit => hit.kind === 'cajon'))
})

test('all lights correspond to actual active days, distinct voices and ordered strikes', () => {
    for (let id = 0; id < 25; id++) {
        const { steps, bpm } = compose(dense, 'listener' + id, 'gitlab')
        assert.equal(bpm, 110)
        for (const { notes, week } of steps) {
            assert.equal(new Set(notes.map(n => n.midi)).size, notes.length)
            notes.forEach(({ row, velocity, delay }, i) => {
                assert.ok(dense.weeks[week].days[row].count > 0)
                assert.ok(velocity > 0 && velocity <= 1)
                if (i) assert.ok(delay > notes[i - 1].delay)
            })
        }
    }
})

test('empty accounts have no playable notes or drums', () => {
    const score = arrange(calendar(() => 0))
    assert.equal(score.total, 0)
    for (const { id } of styles) {
        for (const { index } of score.steps) {
            const events = arrangeStep(score, index, id)
            assert.deepEqual(events, { notes: [], parts: [], drums: [] })
        }
    }
})

test('style changes preserve melody rows, rests and tempo without mutating the score', () => {
    const score = arrange(calendar((w, d) => w % 5 ? d + w : 0))
    const original = structuredClone(score)
    const tick = 30 / score.bpm
    for (const { id } of styles) {
        for (const step of score.steps) {
            const result = arrangeStep(score, step.index, id, true)
            assert.deepEqual(result.notes.map(n => n.row), step.notes.map(n => n.row))
            assert.deepEqual(result.notes.map(n => n.midi % 12), step.notes.map(n => n.midi % 12))
            for (const event of [...result.parts, ...result.notes, ...result.drums]) {
                assert.ok(event.delay >= 0 && event.delay < tick * .85)
                assert.ok(event.velocity > 0 && event.velocity <= 1)
                if (!event.kind) assert.ok(Number.isFinite(event.midi) && event.duration > 0)
            }
        }
    }
    assert.deepEqual(score, original)
})

test('switching mid-chord uses the current harmony and the selected rhythm section', () => {
    const score = arrange(dense)
    const events = styles.map(s => arrangeStep(score, 1, s.id, true))
    const [felt, jazz, ambient, classical, chip] = events
    assert.deepEqual(felt.notes, score.steps[1].notes)
    assert.ok(jazz.parts.some(p => p.voice === 'keys'))
    assert.ok(jazz.drums.length)
    assert.deepEqual(ambient.parts.filter(p => p.voice === 'cloud').map(p => p.midi),
        score.steps[0].chord.upper)
    assert.ok(classical.parts.some(p => p.voice === 'strings'))
    assert.equal(ambient.drums.length + classical.drums.length, 0)
    assert.equal(chip.parts.filter(p => p.voice === 'pulse').length, 4)
})

test('style URLs round-trip with the same calendar, and old links still play felt piano', () => {
    const path = '/niyamax?platform=gitlab#' + encodeCalendar(dense)
    for (const { id } of styles) {
        const styled = withStyle(path, id)
        const params = new URL(styled, 'https://localhost').searchParams
        assert.equal(readStyle(params.get('style')), id)
        assert.equal(withStyle(styled, 'piano'), path)
    }
    assert.equal(readStyle('unrecognized'), 'piano')
    const retired = new URL(path, 'https://localhost')
    retired.searchParams.set('style', 'rock')
    assert.equal(readStyle(retired.searchParams.get('style')), 'piano')
    assert.equal(withStyle(path, 'rock'), path)
})

test('varied phrases let quiet days ring out and preserve the busiest week', () => {
    const input = calendar((w, d) => w === 35 ? 31 : d === w % 7 ? 1 : 0)
    const { steps, peakIndex } = arrange(input)
    assert.equal(peakIndex, 35)
    assert.ok(steps.some(s => s.week === peakIndex && s.notes.length))
    assert.ok(steps.some(step => step.energy > 0 && !step.notes.length))
    assert.ok(new Set(steps.flatMap(step => step.notes.map(n => n.duration))).size >= 3)
})

test('each style stays in time through sparse and dense years across keys', () => {
    for (let user = 0; user < 24; user++) {
        const input = calendar((w, d) => (w + user) % 11 < 4 ? 0 : ((w + 1) * (d + user)) % 36)
        const score = compose(input, 'player' + user, 'github')
        for (const { id } of styles) {
            for (const step of score.steps) {
                const { notes, parts, drums } = arrangeStep(score, step.index, id, true)
                for (const e of [...notes, ...parts, ...drums]) {
                    assert.ok(e.delay >= 0 && e.delay < .9 * 30 / score.bpm)
                    assert.ok(e.velocity > 0 && e.velocity <= 1)
                    if (!e.kind) assert.ok(Number.isFinite(e.midi) && e.duration > 0)
                }
            }
        }
    }
})

test('a sparse year still has a refrain without lighting inactive cells', () => {
    const score = arrange(calendar((w, d) => w === 27 && d === 4 ? 17 : 0))
    const active = score.steps.filter(step => step.notes.length)
    assert.ok(active.length)
    assert.ok(active.every(s => s.week === 27 && s.notes.every(n => n.row === 4)))
    for (const section of [0, 32, 96]) {
        const opening = score.steps.slice(section, section + 16).filter(step => step.carried)
        assert.deepEqual(opening.slice(0, score.motif.length).map(s => s.carried.midi), score.motif)
        for (const { id } of styles) {
            for (const step of opening) {
                const events = arrangeStep(score, step.index, id)
                assert.equal(events.notes.length, 0)
                assert.ok(events.parts.some(n => n.midi === step.carried.midi))
            }
        }
    }
})

test('calendar patterns can select different melodies for an equal yearly total', () => {
    const tunes = [0, 1, 2].map(day => arrange(calendar((w, d) => d === day ? 4 : 0)))
    const contours = tunes.map(song => song.motif.map(pitch => pitch - song.tonic).join(','))
    assert.equal(new Set(contours).size, 3)
    assert.equal(new Set(tunes.map(song => song.bpm)).size, 1)
    for (const tune of tunes) {
        for (let q = 0; q < 4; q++) {
            const weeks = tune.steps.slice(q * 32, q * 32 + 32).map(step => step.week)
            assert.deepEqual([...new Set(weeks)], Array.from({ length: 13 }, (_, i) => q * 13 + i))
        }
    }
})

test('moving the same work between days changes the hook, even with identical weekday totals', () => {
    const variants = new Set()
    for (let shift = 0; shift < 52; shift++) {
        const pattern = calendar((w, d) => {
            if (d === 4) return w === 0 ? 22 : 10
            if (d === 1) return w === shift ? 7 : 1
            if (d === 2) return w === shift ? 1 : 7
            return 0
        })
        const score = arrange(pattern)
        assert.equal(score.peakIndex, 0)
        assert.equal(score.key, 'E♭ major')
        assert.equal(score.total, 948)
        variants.add(score.steps.slice(0, 16).map(step => step.notes[0]?.midi || 0).join(','))
    }
    assert.equal(variants.size, 52)
})

test('every held note lands on the chord and the tune stays singable', () => {
    for (let i = 0; i < 70; i++) {
        const input = calendar((w, d) => 1 + (w * 11 + d * 5 + i) % 18)
        const score = compose(input, 'listener' + i, 'github')
        const hook = score.steps.slice(0, 16).filter(s => s.notes.length)
        assert.equal(hook.length, 8)
        for (const [j, step] of hook.entries()) {
            const note = step.notes[0]
            if (j) assert.ok(Math.abs(note.midi - hook[j - 1].notes[0].midi) <= 7)
            if (note.duration > 2.5 * 30 / score.bpm) {
                const pitches = [step.chord.bass, ...step.chord.upper]
                assert.ok(pitches.some(n => n % 12 === note.midi % 12))
            }
        }
    }
})

test('the bass and kit share downbeats, leave space for the bridge and rest at the cadence', () => {
    const score = arrange(dense)
    for (const id of ['piano', 'jazz', 'chip']) {
        const { parts, drums } = arrangeStep(score, 96, id)
        assert.ok(parts.find(n => n.voice === 'bass' && n.midi === score.steps[96].chord.bass))
        assert.ok(drums.some(d => ['kick', 'thump', 'cajon'].includes(d.kind)))
        for (let i = 120; i < 128; i++) assert.deepEqual(arrangeStep(score, i, id).drums, [])
    }
})

test('each genre uses its own kit, and each hit has a real indexed sample', () => {
    const score = arrange(dense)
    const base = new URL('../public/instruments/', import.meta.url)
    const index = JSON.parse(readFileSync(new URL('index.json', base), 'utf8'))
    const owners = new Map()
    for (const { id } of styles) {
        const used = new Set()
        for (const step of score.steps) {
            for (const hit of arrangeStep(score, step.index, id).drums) {
                const sound = kits[id][hit.kind]
                assert.ok(sound, id + ' / ' + hit.kind)
                assert.ok(Number.isFinite(hit.midi))
                used.add(sound.sample)
                for (let take = 1; take <= sound.takes; take++) {
                    const name = sound.sample + take
                    const [root, start, length] = index[name][0]
                    assert.ok(root > 0 && start >= 0 && length > 0)
                    assert.equal(owners.get(name) ?? id, id)
                    owners.set(name, id)
                }
            }
        }
        assert.ok(used.size >= 2, id)
    }
    for (const bank of ['percussion', 'rhythm']) {
        assert.ok(readFileSync(new URL(bank + '.mp3', base)).length > 0)
    }
})

test('classical timpani follow the bass, and ambient and classical leave the final bar clear', () => {
    const score = arrange(dense)
    for (const step of score.steps) {
        const { drums } = arrangeStep(score, step.index, 'classical')
        for (const hit of drums.filter(d => d.kind === 'timpani')) {
            assert.equal(hit.midi % 12, step.chord.bass % 12)
        }
        if (step.index >= 120) {
            assert.equal(drums.length, 0)
            assert.equal(arrangeStep(score, step.index, 'ambient').drums.length, 0)
        }
    }
})

test('Trance carries the pulse through empty weeks and drops the kick in the breakdown', () => {
    const score = arrange(calendar(w => w === 4 ? 2 : 0))
    const arrangeTrance = i => arrangeStep(score, i, 'trance')
    for (const i of [0, 32, 96, 98]) {
        assert.ok(arrangeTrance(i).drums.some(hit => hit.kind === 'kick'), i)
    }
    assert.ok(arrangeTrance(97).parts.some(note => note.voice === 'tranceBass'))
    for (let i = 64; i < 96; i++) assert.ok(arrangeTrance(i).drums.every(hit => hit.kind !== 'kick'))
    assert.ok(arrangeTrance(88).drums.some(hit => hit.kind === 'rise'))
    assert.ok(arrangeStep(score, 67, 'trance', true).parts.some(note => note.voice === 'trancePad'))
})
