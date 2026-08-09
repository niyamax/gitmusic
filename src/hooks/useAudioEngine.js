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

// Palette of soothing sounds
const SOOTHING_TYPES = ['fmsine', 'fattriangle', 'fmtriangle', 'pulse'];

// Fallback hash for initial load
export const getSignatureOscillator = (username) => {
    let hash = 0;
    for (let i = 0; i < username.length; i++) {
        hash = username.charCodeAt(i) + ((hash << 5) - hash);
    }
    return SOOTHING_TYPES[Math.abs(hash) % SOOTHING_TYPES.length];
};

export function useAudioEngine(username, volumes = DEFAULT_VOLUMES, data = null) {
    const gainRef = useRef(null);
    const limiterRef = useRef(null);
    const filterRef = useRef(null); // Low-pass filter for soothing tone
    const padFilterRef = useRef(null); // Dedicated filter for pads
    const synthRef = useRef(null);
    const padSynthRef = useRef(null);
    const drumSynthRef = useRef(null);
    const metalSynthRef = useRef(null);
    const recorderRef = useRef(null);
    const pianoReverbRef = useRef(null); // Reverb for Lead/Piano
    const padReverbRef = useRef(null);   // Massive Reverb for Pads

    // Initialize audio engine
    useEffect(() => {
        // Master Gain (Fixed at 0dB, individual tracks controlled separately)
        gainRef.current = new Tone.Gain(1).toDestination();

        // Recorder
        recorderRef.current = new Tone.Recorder();

        // Master Limiter
        limiterRef.current = new Tone.Limiter(-3);
        limiterRef.current.connect(gainRef.current);
        limiterRef.current.connect(recorderRef.current);

        // 1. Piano Reverb (Clean but spacious)
        pianoReverbRef.current = new Tone.Reverb({
            decay: 12,
            preDelay: 0.01,
            wet: 0.7
        }).toDestination();
        pianoReverbRef.current.connect(limiterRef.current);

        // 2. Pad Reverb (Deep, atmospheric wash)
        padReverbRef.current = new Tone.Reverb({
            decay: 10,       // Huge decay
            preDelay: 0.5,  // Slow onset
            wet: 0.8       // 100% Wet (pure atmosphere)
        }).toDestination();
        padReverbRef.current.connect(limiterRef.current);

        // Low-Pass Filter (Connects to Piano Reverb)
        filterRef.current = new Tone.Filter(2500, "lowpass", -12);
        filterRef.current.connect(pianoReverbRef.current);

        // Determine Oscillator Type (Ambient Palette)
        // If data exists, choose based on activity. Else, fallback to username hash.
        let oscType = getSignatureOscillator(username);

        if (data && data.weeks) {
            let totalContribs = 0;
            data.weeks.forEach(w => w.days.forEach(d => totalContribs += d.count));

            // // Map intensity to sound texture - AMBIENT EDITION
            // if (totalContribs < 500) oscType = 'fmsine';        // Electric Piano
            // else if (totalContribs < 1500) oscType = 'fmsine';    // Soft Flute
            // else if (totalContribs < 3000) oscType = 'fmsine'; // Warm Pad-like Lead
            // else oscType = 'fmsine';                                // Richer tone for high energy
        }

        // Lead Synth (Piano/Pluck Vibe) -> Piano Reverb
        synthRef.current = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'fmsine' },
            envelope: {
                attack: 0.02,  // Faster attack (piano-like)
                decay: 1,
                sustain: 0.2,
                release: 2     // Long release tail
            }
        }).connect(pianoReverbRef.current);
        synthRef.current.volume.value = volumes.melody ?? DEFAULT_VOLUMES.melody;

        // Pad Synth (Deep Background) -> Pad Reverb
        // 1. Create a LowPass filter to cut the buzz
        padFilterRef.current = new Tone.Filter(800, "lowpass");
        padFilterRef.current.connect(padReverbRef.current);

        padSynthRef.current = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: "sawtooth" },
            envelope: {
                attack: 2,
                decay: 0.1,
                sustain: 1,
                release: 4
            }
        }).connect(padFilterRef.current);
        padSynthRef.current.volume.value = volumes.pad ?? DEFAULT_VOLUMES.pad;

        // Drum Synth (Kick & Snare) - Very Soft / Lo-fi
        drumSynthRef.current = new Tone.MembraneSynth({
            pitchDecay: 0.05,
            octaves: 4,
            oscillator: { type: "sine" },
            envelope: { attack: 0.01, decay: 0.4, sustain: 0.01, release: 1.4 }
        }).connect(limiterRef.current); // Drums skip reverb to stay punchy (or maybe light reverb?)
        drumSynthRef.current.volume.value = volumes.drum ?? DEFAULT_VOLUMES.drum;

        // Metal Synth (HiHats) - Shaker Vibe
        metalSynthRef.current = new Tone.MetalSynth({
            frequency: 200,
            envelope: { attack: 0.01, decay: 0.05, release: 0.05 },
            harmonicity: 3.1,
            modulationIndex: 10,
            resonance: 2000,
            octaves: 1
        }).connect(limiterRef.current); // Connect to Limiter for clarity (bypass filter)
        metalSynthRef.current.volume.value = volumes.metal ?? DEFAULT_VOLUMES.metal;

        return () => {
            if (synthRef.current) synthRef.current.dispose();
            if (padSynthRef.current) padSynthRef.current.dispose();
            if (drumSynthRef.current) drumSynthRef.current.dispose();
            if (metalSynthRef.current) metalSynthRef.current.dispose();
            if (filterRef.current) filterRef.current.dispose();

            // FIX 2 (Cleanup): Dispose the pad filter
            if (padFilterRef.current) padFilterRef.current.dispose();

            if (pianoReverbRef.current) pianoReverbRef.current.dispose();
            if (padReverbRef.current) padReverbRef.current.dispose();
            if (limiterRef.current) limiterRef.current.dispose();
            if (gainRef.current) gainRef.current.dispose();
            if (recorderRef.current) recorderRef.current.dispose();
        };
    }, [username, data]); // Re-run when data loads to switch instrument

    // Update separate volumes live
    useEffect(() => {
        if (synthRef.current) synthRef.current.volume.rampTo(volumes.melody ?? DEFAULT_VOLUMES.melody, 0.1);
        if (padSynthRef.current) padSynthRef.current.volume.rampTo(volumes.pad ?? DEFAULT_VOLUMES.pad, 0.1);
        if (drumSynthRef.current) drumSynthRef.current.volume.rampTo(volumes.drum ?? DEFAULT_VOLUMES.drum, 0.1);
        if (metalSynthRef.current) metalSynthRef.current.volume.rampTo(volumes.metal ?? DEFAULT_VOLUMES.metal, 0.1);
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

    // Play a resolved melody note, with slight timing/velocity humanization
    const playNote = useCallback((note, velocity, time) => {
        const vel = Math.min(1, Math.max(0.1, velocity + (Math.random() - 0.5) * 0.08));
        synthRef.current?.triggerAttackRelease(note, "8n", humanize(time), vel);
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
        padSynthRef.current?.triggerAttackRelease(notes, "1n", humanize(time, 0.02));
        return pcs;
    }, []);

    // Play kick drum
    const playKick = useCallback((time) => {
        drumSynthRef.current?.triggerAttackRelease("C2", "8n", time);
    }, []);

    // Play snare (slightly loose against the tight kick)
    const playSnare = useCallback((time) => {
        drumSynthRef.current?.triggerAttackRelease("G2", "8n", humanize(time, 0.006));
    }, []);

    // Play hi-hat
    const playHiHat = useCallback((time, velocity = 0.2) => {
        const vel = Math.max(0.05, velocity + (Math.random() - 0.5) * 0.08);
        metalSynthRef.current?.triggerAttackRelease("32n", humanize(time, 0.006), vel);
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
