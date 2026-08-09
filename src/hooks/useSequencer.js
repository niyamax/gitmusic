import { useState, useRef, useCallback } from 'react';
import * as Tone from 'tone';

// Helper to get signature scale based on username hash
// Helper to get a random scale from the safe list
const getRandomScale = () => {
    const SCALES = ['pentatonic', 'lydian', 'dorian', 'phrygianDom', 'mixolydian', 'harmonicMinor', 'hirajoshi'];
    return SCALES[Math.floor(Math.random() * SCALES.length)];
};

export function useSequencer(audioEngine, username) {
    const [isPlaying, setIsPlaying] = useState(false);
    const [activeCol, setActiveCol] = useState(-1);
    const [activeNotes, setActiveNotes] = useState([]);

    // Initial scale is random for every session/refresh
    const signatureScaleRef = useRef(getRandomScale());
    const signatureScale = signatureScaleRef.current;

    const [scaleType, setScaleType] = useState(signatureScale);
    const [currentPattern, setCurrentPattern] = useState('Zen');
    const [bpm, setBpm] = useState(80);
    const [autoScale, setAutoScale] = useState(true);

    const scaleTypeRef = useRef(signatureScale);
    const autoScaleRef = useRef(true);
    const sequenceRef = useRef(null);
    const chordPcsRef = useRef(null); // pitch classes of the chord currently under the melody

    const {
        getMelodyNote, playNote, playChord, playKick, playSnare, playHiHat,
        stopAllSound, resumeMaster, setBreathTempo
    } = audioEngine;

    // Determine scale based on activity level
    // FIXED: Use Single Signature Scale for consistent musical journey per user
    const getScaleForActivity = (activity) => {
        return { scale: scaleTypeRef.current, pattern: 'Flow' };
    };

    // Calculate block activity (sum of levels in a 4-week block)
    const getBlockActivity = (data, colIndex) => {
        const blockStart = Math.floor(colIndex / 4) * 4;
        let activity = 0;
        for (let i = 0; i < 4; i++) {
            if (data.weeks[blockStart + i]) {
                data.weeks[blockStart + i].days.forEach(d => activity += d.level);
            }
        }
        return activity;
    };

    // Start playback
    const play = useCallback(async (data) => {
        if (!data) return;

        await Tone.start();
        Tone.context.lookAhead = 0.1; // Increase lookahead for mobile stability
        resumeMaster(); // undo the fade-out from a previous stop

        // Gentle swing on the 8th grid for groove
        Tone.Transport.swing = 0.15;
        Tone.Transport.swingSubdivision = "8n";

        chordPcsRef.current = null;
        const cols = data.weeks.map((_, i) => i);

        if (sequenceRef.current) sequenceRef.current.dispose();

        sequenceRef.current = new Tone.Sequence((time, colIndex) => {
            const week = data.weeks[colIndex];
            if (!week) return;

            const beat = colIndex % 4;
            const blockActivity = getBlockActivity(data, colIndex);

            // --- CHORD PAD LOGIC ---
            // Chords follow a curated progression per scale (one chord per 4-week
            // block); quiet blocks get a thinner root+fifth voicing.
            if (colIndex % 4 === 0) {
                chordPcsRef.current = playChord(
                    scaleTypeRef.current,
                    Math.floor(colIndex / 4),
                    time,
                    { thin: blockActivity <= 4 }
                );
            }

            // --- SCALE/MOOD LOGIC ---
            if (autoScaleRef.current && beat === 0) {
                const { scale, pattern } = getScaleForActivity(blockActivity);
                setScaleType(scale);
                scaleTypeRef.current = scale;
                setCurrentPattern(pattern);
            }

            // --- DRUM LOGIC ---
            const isBusy = blockActivity > 15;
            const isMedium = blockActivity > 5;

            if (beat === 0) {
                playKick(time);
            } else if (beat === 2 && isMedium) {
                playSnare(time);
            } else if (isBusy) {
                playHiHat(time, 0.3);
            } else if (isMedium && (beat === 1 || beat === 3)) {
                playHiHat(time, 0.2);
            }

            // --- MELODY LOGIC ---
            const activeDays = week.days
                .map((d, i) => ({ day: d, index: i }))
                .filter(item => item.day.level > 0);

            if (activeDays.length > 0) {
                let selectedNotes = [];
                const roll = Math.random();

                // 40% chance: Single Note (Melodic)
                // 40% chance: Sparse Chord (2-3 notes)
                // 20% chance: Cluster (up to 4 notes)

                if (roll < 0.4) {
                    // Pick one random note for a clear melody line
                    const randomIdx = Math.floor(Math.random() * activeDays.length);
                    selectedNotes = [activeDays[randomIdx]];
                } else if (roll < 0.8) {
                    // Pick 2-3 random notes for a sparse chord
                    const shuffled = [...activeDays].sort(() => 0.5 - Math.random());
                    selectedNotes = shuffled.slice(0, 2 + Math.floor(Math.random() * 2));
                } else {
                    // Play up to 4 notes for a richer texture, but avoid full 7-note chords
                    const shuffled = [...activeDays].sort(() => 0.5 - Math.random());
                    selectedNotes = shuffled.slice(0, 4);
                }

                // Resolve pitches first: strong beats snap to chord tones so the
                // melody lands on the harmony; dedupe days that resolve to the
                // same pitch (common after snapping).
                const accent = beat === 0 || beat === 2;
                const seen = new Set();
                const resolved = [];
                selectedNotes.forEach(({ day, index }) => {
                    const { note, velocity } = getMelodyNote(scaleTypeRef.current, index, day.level, {
                        chordPcs: chordPcsRef.current,
                        accent
                    });
                    if (seen.has(note)) return;
                    seen.add(note);
                    resolved.push({ note, velocity });
                });

                // Strum low-to-high (~30ms apart) instead of a block hit
                resolved
                    .sort((a, b) => Tone.Frequency(a.note).toMidi() - Tone.Frequency(b.note).toMidi())
                    .forEach(({ note, velocity }, i) => {
                        playNote(note, velocity, time + i * 0.03);
                    });

                Tone.Draw.schedule(() => {
                    setActiveCol(colIndex);
                    setActiveNotes(selectedNotes.map(n => n.index));
                }, time);
            }
        }, cols, "8n").start("0:0:0");

        // Adaptive BPM
        let totalContribs = 0;
        data.weeks.forEach(w => w.days.forEach(d => totalContribs += d.count));
        const calculatedBpm = Math.min(110, Math.max(80, 80 + Math.floor(totalContribs / 50)));

        Tone.Transport.bpm.value = calculatedBpm;
        setBpm(calculatedBpm);
        setBreathTempo(calculatedBpm); // pad breathes once per progression cycle
        Tone.Transport.start();
        setIsPlaying(true);
    }, [getMelodyNote, playNote, playChord, playKick, playSnare, playHiHat, resumeMaster, setBreathTempo]);

    // Stop playback
    const stop = useCallback(() => {
        // Stop sequence first to avoid referencing halted transport time
        if (sequenceRef.current) {
            sequenceRef.current.stop();
            sequenceRef.current.dispose();
            sequenceRef.current = null;
        }

        Tone.Transport.stop();
        Tone.Transport.cancel(); // Clear all scheduled events
        Tone.Transport.position = "0:0:0"; // Reset position safely

        stopAllSound(); // release held notes and fade tails — stop means silence

        setIsPlaying(false);
        setActiveCol(-1);
        setActiveNotes([]);
    }, [stopAllSound]);

    // Toggle playback
    const toggle = useCallback(async (data) => {
        if (isPlaying) {
            stop();
        } else {
            await play(data);
        }
    }, [isPlaying, play, stop]);

    // Change scale manually
    const changeScale = useCallback((value) => {
        if (value === 'auto') {
            setAutoScale(true);
            autoScaleRef.current = true;
        } else {
            setAutoScale(false);
            autoScaleRef.current = false;
            setScaleType(value);
            scaleTypeRef.current = value;
        }
    }, []);

    return {
        isPlaying,
        activeCol,
        activeNotes,
        scaleType,
        currentPattern,
        bpm,
        autoScale,
        play,
        stop,
        toggle,
        changeScale
    };
}
