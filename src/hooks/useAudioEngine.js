import { useEffect, useRef, useCallback } from 'react';
import * as Tone from 'tone';

const SCALES = {
    pentatonic: ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5'],
    // Lydian: Bright/Dreamy. Removed the 7th(B) in low oct to avoid clutter, kept the #4(F#) for flavor.
    lydian: ['C4', 'E4', 'F#4', 'G4', 'A4', 'C5', 'E5'],
    // Dorian: Soulful/Jazzy. Removed the 2nd(D) to focus on the minor 3rd and major 6th.
    dorian: ['C4', 'Eb4', 'F4', 'G4', 'A4', 'Bb4', 'C5'],
    // Phrygian Dom: Exotic. Removed b2(Db) and b6(Ab) from melody to prevent harsh clashes.
    phrygianDom: ['C4', 'E4', 'F4', 'G4', 'Bb4', 'C5', 'E5'],
    // Mixolydian: Uplifting/Psychedelic (Jerry Garcia style). Major 3rd + Flat 7.
    mixolydian: ['C4', 'E4', 'G4', 'A4', 'Bb4', 'C5', 'D5'],
    // Harmonic Minor: Neoclassical/Dramatic. Spooky vibe with the raised 7th (B).
    harmonicMinor: ['C4', 'Eb4', 'G4', 'Ab4', 'B4', 'C5', 'Eb5'],
    // Hirajoshi: Japanese Pentatonic. Dark, ambient, and introspective.
    hirajoshi: ['C4', 'Db4', 'F4', 'G4', 'Ab4', 'C5', 'Db5']
};

// Full modes in scale order (pitch classes) — used to build real diatonic chords,
// unlike the curated melody SCALES above which omit clashing degrees.
const MODES = {
    pentatonic: ['C', 'D', 'E', 'G', 'A'],
    lydian: ['C', 'D', 'E', 'F#', 'G', 'A', 'B'],
    dorian: ['C', 'D', 'Eb', 'F', 'G', 'A', 'Bb'],
    phrygianDom: ['C', 'Db', 'E', 'F', 'G', 'Ab', 'Bb'],
    mixolydian: ['C', 'D', 'E', 'F', 'G', 'A', 'Bb'],
    harmonicMinor: ['C', 'D', 'Eb', 'F', 'G', 'Ab', 'B'],
    hirajoshi: ['C', 'Db', 'F', 'G', 'Ab']
};

// Curated chord progressions per scale, as degrees into MODES.
// Each chord holds for one 4-week block; the sequence loops across the year.
const PROGRESSIONS = {
    pentatonic: [0, 3, 4, 3],      // Am/C -> C/G -> Dsus -> C/G (quartal, open)
    lydian: [0, 1, 0, 4],          // I -> II -> I -> V (classic bright lydian lift)
    dorian: [0, 3, 0, 6],          // i -> IV -> i -> bVII (soulful vamp)
    phrygianDom: [0, 1, 0, 1],     // I -> bII (flamenco push-pull)
    mixolydian: [0, 6, 4, 6],      // I -> bVII -> v -> bVII (uplifting rock modal)
    harmonicMinor: [0, 5, 4, 0],   // i -> bVI -> V -> i (dramatic cadence)
    hirajoshi: [0, 2, 3, 0]        // Fm/C -> Db/F -> Gsus (quartal) -> Fm/C
};

// Pads stay in a low-mid window (F2..F4) regardless of voice-leading pulls
const PAD_RANGE = { min: 41, max: 65 };

// Given target midi voices from the previous chord, place each pitch class in the
// octave that moves the least — minimal-motion voice leading.
const voiceLead = (pitchClasses, prevMidis) => {
    const targets = prevMidis && prevMidis.length ? prevMidis : [48, 52, 55];
    return pitchClasses.map((pc, i) => {
        const target = targets[i % targets.length];
        let best = null;
        for (let oct = 2; oct <= 4; oct++) {
            const midi = Tone.Frequency(pc + oct).toMidi();
            if (midi < PAD_RANGE.min || midi > PAD_RANGE.max) continue;
            if (best === null || Math.abs(midi - target) < Math.abs(best - target)) best = midi;
        }
        return best ?? Tone.Frequency(pc + '3').toMidi();
    });
};

// Find the nearest scale index whose pitch class belongs to the current chord
const snapToChordTone = (scale, noteIndex, chordPcs) => {
    for (let dist = 0; dist < scale.length; dist++) {
        for (const dir of dist === 0 ? [0] : [-dist, dist]) {
            const idx = noteIndex + dir;
            if (idx < 0 || idx >= scale.length) continue;
            if (chordPcs.includes(scale[idx].replace(/\d/g, ''))) return idx;
        }
    }
    return noteIndex;
};

// Push events a hair late (never early — stays ahead of the audio clock)
const humanize = (time, spread = 0.012) => time + Math.random() * spread;

const VELOCITIES = [0, 0.5, 0.6, 0.7, 0.8];

// Default volumes if not provided
const DEFAULT_VOLUMES = { melody: -10, pad: -20, drum: -8, metal: -14 };

// Sampled grand piano (Salamander, hosted by Tone.js). Covers the melody
// range with real recordings; Sampler pitch-shifts between anchor notes.
const PIANO_BASE_URL = 'https://tonejs.github.io/audio/salamander/';
const PIANO_SAMPLES = {
    'F#3': 'Fs3.mp3', 'A3': 'A3.mp3',
    'C4': 'C4.mp3', 'D#4': 'Ds4.mp3', 'F#4': 'Fs4.mp3', 'A4': 'A4.mp3',
    'C5': 'C5.mp3', 'D#5': 'Ds5.mp3', 'F#5': 'Fs5.mp3', 'A5': 'A5.mp3',
    'C6': 'C6.mp3'
};

export function useAudioEngine(username, volumes = DEFAULT_VOLUMES) {
    const gainRef = useRef(null);
    const limiterRef = useRef(null);
    const compressorRef = useRef(null); // Gentle glue on the full mix
    const filterRef = useRef(null); // Low-pass filter for felt-piano warmth
    const padFilterRef = useRef(null); // Dedicated filter for pads
    const padLfoRef = useRef(null); // Slow sweep on the pad filter for movement
    const padChorusRef = useRef(null); // Stereo width for the pad
    const padBreathGainRef = useRef(null); // Breathing swell on the pad level
    const padBreathLfoRef = useRef(null);
    const pianoRef = useRef(null); // Sampled grand piano (async load)
    const synthRef = useRef(null); // Synth fallback until/if samples load
    const padSynthRef = useRef(null);
    const drumSynthRef = useRef(null); // Kick
    const snareSynthRef = useRef(null);
    const snareFilterRef = useRef(null);
    const hatSynthRef = useRef(null);
    const hatFilterRef = useRef(null);
    const recorderRef = useRef(null);
    const pianoReverbRef = useRef(null); // Reverb for Lead/Piano
    const padReverbRef = useRef(null);   // Massive Reverb for Pads

    // Initialize audio engine
    useEffect(() => {
        // Master chain: sources -> compressor -> limiter -> gain -> speakers.
        // Everything flows through one path so speakers and recorder hear the
        // same mix (previously the reverbs were double-routed to destination).
        gainRef.current = new Tone.Gain(1).toDestination();

        // Recorder
        recorderRef.current = new Tone.Recorder();

        // Master Limiter
        limiterRef.current = new Tone.Limiter(-3);
        limiterRef.current.connect(gainRef.current);
        limiterRef.current.connect(recorderRef.current);

        // Gentle glue compression on the full mix
        compressorRef.current = new Tone.Compressor({
            threshold: -20,
            ratio: 2.5,
            attack: 0.02,
            release: 0.25
        });
        compressorRef.current.connect(limiterRef.current);

        // 1. Piano Reverb — spacious but dry enough that the piano reads
        // as an instrument in a room, not a wash
        pianoReverbRef.current = new Tone.Reverb({
            decay: 8,
            preDelay: 0.03,
            wet: 0.4
        });
        pianoReverbRef.current.connect(compressorRef.current);

        // 2. Pad Reverb (Deep, atmospheric wash)
        padReverbRef.current = new Tone.Reverb({
            decay: 10,       // Huge decay
            preDelay: 0.5,  // Slow onset
            wet: 0.8       // Pure atmosphere
        });
        padReverbRef.current.connect(compressorRef.current);

        // Felt-piano warmth: the lead plays through this into its reverb
        filterRef.current = new Tone.Filter(3200, "lowpass", -12);
        filterRef.current.connect(pianoReverbRef.current);

        // Lead: sampled grand piano. Loads async; the synth below covers
        // playback until samples arrive (or if the CDN is unreachable).
        pianoRef.current = new Tone.Sampler({
            urls: PIANO_SAMPLES,
            baseUrl: PIANO_BASE_URL,
            release: 1.4
        }).connect(filterRef.current);
        pianoRef.current.volume.value = volumes.melody ?? DEFAULT_VOLUMES.melody;

        synthRef.current = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'fmsine' },
            envelope: {
                attack: 0.02,  // Faster attack (piano-like)
                decay: 1,
                sustain: 0.2,
                release: 2     // Long release tail
            }
        }).connect(filterRef.current);
        synthRef.current.volume.value = volumes.melody ?? DEFAULT_VOLUMES.melody;

        // Pad: detuned voices + chorus for width, slow filter sweep for
        // movement so held chords evolve instead of sitting static
        padFilterRef.current = new Tone.Filter(800, "lowpass");
        padFilterRef.current.connect(padReverbRef.current);

        padLfoRef.current = new Tone.LFO(0.05, 500, 1100);
        padLfoRef.current.connect(padFilterRef.current.frequency);
        padLfoRef.current.start();

        // Breathing: the pad bed slowly recedes toward silence and swells
        // back (~8s cycle). Sits before the reverb so the tail hangs on
        // through each dip and the swell rises out of it. The dip and the
        // filter sweep run at different periods, so the movement never
        // repeats exactly.
        padBreathGainRef.current = new Tone.Gain(1);
        padBreathGainRef.current.connect(padFilterRef.current);

        padBreathLfoRef.current = new Tone.LFO(0.125, 0.15, 1);
        padBreathLfoRef.current.connect(padBreathGainRef.current.gain);
        padBreathLfoRef.current.start();

        padChorusRef.current = new Tone.Chorus({
            frequency: 0.5,
            delayTime: 3.5,
            depth: 0.4,
            wet: 0.3
        }).start();
        padChorusRef.current.connect(padBreathGainRef.current);

        padSynthRef.current = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: "fatsawtooth", count: 3, spread: 24 },
            envelope: {
                attack: 2,
                decay: 0.1,
                sustain: 1,
                release: 4
            }
        }).connect(padChorusRef.current);
        padSynthRef.current.volume.value = volumes.pad ?? DEFAULT_VOLUMES.pad;

        // Kick — soft round thump (small pitch sweep, no laser drop)
        drumSynthRef.current = new Tone.MembraneSynth({
            pitchDecay: 0.04,
            octaves: 3,
            oscillator: { type: "sine" },
            envelope: { attack: 0.01, decay: 0.4, sustain: 0.01, release: 1.4 }
        }).connect(compressorRef.current);
        drumSynthRef.current.volume.value = volumes.drum ?? DEFAULT_VOLUMES.drum;

        // Snare — filtered noise burst (brush-like), replaces the pitched tom hit
        snareFilterRef.current = new Tone.Filter(1800, "bandpass");
        snareFilterRef.current.connect(compressorRef.current);
        snareSynthRef.current = new Tone.NoiseSynth({
            noise: { type: "pink" },
            envelope: { attack: 0.002, decay: 0.15, sustain: 0 }
        }).connect(snareFilterRef.current);
        snareSynthRef.current.volume.value = volumes.drum ?? DEFAULT_VOLUMES.drum;

        // Hi-hat — short high-passed noise tick (shaker), replaces the clangy MetalSynth
        hatFilterRef.current = new Tone.Filter(8000, "highpass");
        hatFilterRef.current.connect(compressorRef.current);
        hatSynthRef.current = new Tone.NoiseSynth({
            noise: { type: "white" },
            envelope: { attack: 0.001, decay: 0.05, sustain: 0 }
        }).connect(hatFilterRef.current);
        hatSynthRef.current.volume.value = volumes.metal ?? DEFAULT_VOLUMES.metal;

        return () => {
            if (pianoRef.current) pianoRef.current.dispose();
            if (synthRef.current) synthRef.current.dispose();
            if (padSynthRef.current) padSynthRef.current.dispose();
            if (drumSynthRef.current) drumSynthRef.current.dispose();
            if (snareSynthRef.current) snareSynthRef.current.dispose();
            if (snareFilterRef.current) snareFilterRef.current.dispose();
            if (hatSynthRef.current) hatSynthRef.current.dispose();
            if (hatFilterRef.current) hatFilterRef.current.dispose();
            if (filterRef.current) filterRef.current.dispose();
            if (padFilterRef.current) padFilterRef.current.dispose();
            if (padLfoRef.current) padLfoRef.current.dispose();
            if (padChorusRef.current) padChorusRef.current.dispose();
            if (padBreathGainRef.current) padBreathGainRef.current.dispose();
            if (padBreathLfoRef.current) padBreathLfoRef.current.dispose();
            if (pianoReverbRef.current) pianoReverbRef.current.dispose();
            if (padReverbRef.current) padReverbRef.current.dispose();
            if (compressorRef.current) compressorRef.current.dispose();
            if (limiterRef.current) limiterRef.current.dispose();
            if (gainRef.current) gainRef.current.dispose();
            if (recorderRef.current) recorderRef.current.dispose();
        };
    }, [username]); // One engine per user; data no longer changes the instruments

    // Update separate volumes live
    useEffect(() => {
        if (pianoRef.current) pianoRef.current.volume.rampTo(volumes.melody ?? DEFAULT_VOLUMES.melody, 0.1);
        if (synthRef.current) synthRef.current.volume.rampTo(volumes.melody ?? DEFAULT_VOLUMES.melody, 0.1);
        if (padSynthRef.current) padSynthRef.current.volume.rampTo(volumes.pad ?? DEFAULT_VOLUMES.pad, 0.1);
        if (drumSynthRef.current) drumSynthRef.current.volume.rampTo(volumes.drum ?? DEFAULT_VOLUMES.drum, 0.1);
        if (snareSynthRef.current) snareSynthRef.current.volume.rampTo(volumes.drum ?? DEFAULT_VOLUMES.drum, 0.1);
        if (hatSynthRef.current) hatSynthRef.current.volume.rampTo(volumes.metal ?? DEFAULT_VOLUMES.metal, 0.1);
    }, [volumes]);

    const prevVoicingRef = useRef(null); // last pad voicing (midi) for voice leading

    // Resolve which melody note a day should play (pure — no sound).
    // On accented beats the note snaps to the nearest chord tone so the
    // melody agrees with the pad underneath it.
    const getMelodyNote = useCallback((scaleType, dayIndex, level, { chordPcs = null, accent = false } = {}) => {
        const scale = SCALES[scaleType] || SCALES.pentatonic;
        let noteIndex = (dayIndex + level) % scale.length;
        if (accent && chordPcs) {
            noteIndex = snapToChordTone(scale, noteIndex, chordPcs);
        }
        const velocity = (VELOCITIES[level] || 0.5) + (accent ? 0.05 : 0);
        return { note: scale[noteIndex], velocity };
    }, []);

    // Play a resolved melody note, with slight timing/velocity humanization.
    // Uses the sampled piano once its samples are in; falls back to the synth.
    const playNote = useCallback((note, velocity, time) => {
        const vel = Math.min(1, Math.max(0.1, velocity + (Math.random() - 0.5) * 0.08));
        const lead = pianoRef.current?.loaded ? pianoRef.current : synthRef.current;
        lead?.triggerAttackRelease(note, "4n", humanize(time), vel);
    }, []);

    const loadingPadRef = useRef(null); // state of the loading-screen pad

    // Bring the master back up before any new sound starts (stopAllSound fades it)
    const resumeMaster = useCallback(() => {
        const gain = gainRef.current?.gain;
        if (gain) {
            gain.cancelScheduledValues(Tone.now());
            gain.rampTo(1, 0.05);
        }
    }, []);

    // Stop means silence: release everything held and fast-fade the master
    // so reverb tails don't wash on for ten more seconds.
    const stopAllSound = useCallback(() => {
        loadingPadRef.current = null;
        padSynthRef.current?.releaseAll();
        pianoRef.current?.releaseAll();
        synthRef.current?.releaseAll();
        const gain = gainRef.current?.gain;
        if (gain) {
            gain.cancelScheduledValues(Tone.now());
            gain.rampTo(0, 0.25);
        }
    }, []);

    // Tie the pad's breathing to the piece: one full breath per progression
    // cycle (8 beats = 4 chords), phase-started on an inhale so the bed
    // swells in as playback begins.
    const setBreathTempo = useCallback((bpm) => {
        const lfo = padBreathLfoRef.current;
        if (!lfo) return;
        lfo.stop();
        lfo.frequency.value = bpm / 480;
        lfo.phase = 270; // trough — rising as the music starts
        lfo.start();
    }, []);

    // While the loading animation shimmers, hold the tonic chord of the
    // signature scale on the pad — it foreshadows the key of the piece.
    // The breath LFO speeds up to ~2.5Hz to shimmer at the same rate as
    // the flashing grid cells (0.3-0.5s cycles).
    const startLoadingPad = useCallback(async (scaleType) => {
        loadingPadRef.current = { pending: true };
        await Tone.start(); // resolves immediately inside a user gesture
        if (!loadingPadRef.current?.pending) return; // stopped before audio unlocked
        resumeMaster(); // a previous stop may have faded the master out

        const mode = MODES[scaleType] || MODES.pentatonic;
        const pcs = [0, 2, 4].map(offset => mode[offset % mode.length]);
        const midis = voiceLead(pcs, prevVoicingRef.current);
        prevVoicingRef.current = midis; // first music chord voice-leads from here
        const notes = midis.map(m => Tone.Frequency(m, 'midi').toNote());

        // Quicker envelope so the swell is audible even on short loads
        padSynthRef.current?.set({ envelope: { attack: 0.8, release: 0.5 } });
        if (padBreathLfoRef.current) {
            padBreathLfoRef.current.frequency.value = 2.5;
            padBreathLfoRef.current.min = 0.45;
        }
        padSynthRef.current?.triggerAttack(notes);
        loadingPadRef.current = { pending: false };
    }, [resumeMaster]);

    // Release the loading pad when the loading animation ends.
    // handoff: playback is starting right now — melt the held chord over the
    // long playback release so it dissolves into the first music chord
    // (which is the same voice-led tonic) instead of cutting.
    const stopLoadingPad = useCallback(({ handoff = false } = {}) => {
        const state = loadingPadRef.current;
        loadingPadRef.current = null;
        if (!state || state.pending) return;

        if (padBreathLfoRef.current) {
            padBreathLfoRef.current.frequency.value = 0.125;
            padBreathLfoRef.current.min = 0.15;
        }

        if (handoff) {
            padSynthRef.current?.set({ envelope: { attack: 2, release: 4 } });
            padSynthRef.current?.releaseAll();
        } else {
            padSynthRef.current?.releaseAll();
            // Restore the dreamy playback envelope once the quick release is done
            setTimeout(() => {
                padSynthRef.current?.set({ envelope: { attack: 2, release: 4 } });
            }, 600);
        }
    }, []);

    // Play the chord for a progression step, voice-led from the previous chord.
    // Returns the chord's pitch classes so the melody can target them.
    const playChord = useCallback((scaleType, step, time, { thin = false } = {}) => {
        const mode = MODES[scaleType] || MODES.pentatonic;
        const progression = PROGRESSIONS[scaleType] || PROGRESSIONS.pentatonic;
        const degree = progression[step % progression.length];
        const pcs = [0, 2, 4].map(offset => mode[(degree + offset) % mode.length]);

        // Quiet blocks get an open root+fifth instead of the full triad
        const voicedPcs = thin ? [pcs[0], pcs[2]] : pcs;
        const midis = voiceLead(voicedPcs, prevVoicingRef.current);
        prevVoicingRef.current = midis;

        const notes = midis.map(m => Tone.Frequency(m, 'midi').toNote());
        // 2n matches the chord-change rate (4 columns = 2 beats); the 4s
        // release still overlaps naturally into the next chord
        padSynthRef.current?.triggerAttackRelease(notes, "2n", humanize(time, 0.02));
        return pcs;
    }, []);

    // Play kick drum
    const playKick = useCallback((time) => {
        drumSynthRef.current?.triggerAttackRelease("C2", "8n", time);
    }, []);

    // Play snare (slightly loose against the tight kick)
    const playSnare = useCallback((time) => {
        snareSynthRef.current?.triggerAttackRelease("16n", humanize(time, 0.006), 0.6);
    }, []);

    // Play hi-hat
    const playHiHat = useCallback((time, velocity = 0.2) => {
        const vel = Math.max(0.05, velocity + (Math.random() - 0.5) * 0.08);
        hatSynthRef.current?.triggerAttackRelease("32n", humanize(time, 0.006), vel);
    }, []);

    // Start recording
    const startRecording = useCallback(async () => {
        await Tone.start();
        recorderRef.current?.start();
    }, []);

    // Stop recording and return blob
    const stopRecording = useCallback(async () => {
        if (recorderRef.current) {
            const recording = await recorderRef.current.stop();
            return recording;
        }
        return null;
    }, []);

    return {
        getMelodyNote,
        playNote,
        playChord,
        startLoadingPad,
        stopLoadingPad,
        stopAllSound,
        resumeMaster,
        setBreathTempo,
        playKick,
        playSnare,
        playHiHat,
        startRecording,
        stopRecording,
        SCALES,
        MODES,
        PROGRESSIONS,
        VELOCITIES
    };
}
