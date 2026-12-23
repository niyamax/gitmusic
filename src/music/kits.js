// A voice belongs to one kit. Takes are rotated per voice, independently of
// the bar number, so a repeated accent needn't replay the same recording.
function voice(sample, takes, gain, sustain, pan = 'center', bank = 'percussion') {
    return { sample, takes, gain, sustain, pan, bank }
}

export const kits = {
    piano: {
        cajon: voice('cajon', 2, .31, .26, 'center', 'rhythm'),
        tap: voice('tap', 2, .14, .14),
        shaker: voice('shaker', 2, .11, .09, 'left', 'rhythm'),
    },
    jazz: {
        kick: voice('kick', 3, .92, .36, 'center', 'rhythm'),
        thump: voice('thump', 3, .91, .37, 'center', 'rhythm'),
        rim: voice('rim', 3, .22, .29, 'center', 'rhythm'),
        snare: voice('snare', 3, .34, .42, 'center', 'rhythm'),
        ghost: voice('ghost', 3, .32, .24, 'center', 'rhythm'),
        ride: voice('ride', 3, .49, 1.25, 'right', 'rhythm'),
        hat: voice('hat', 3, .33, .18, 'left', 'rhythm'),
        pedal: voice('pedal', 3, .41, .24, 'left', 'rhythm'),
    },
    ambient: {
        frame: voice('frame', 2, .54, 1.04),
        muted: voice('mute', 2, .32, .35, 'left'),
        swell: voice('swell', 1, .24, 2.1, 'right'),
    },
    classical: {
        timpani: voice('timp', 2, .65, 1.32),
        triangle: voice('triangle', 2, .23, .54, 'right'),
    },
    trance: {
        kick: voice('tranceKick', 1, .36, .21, 'center', 'trance'),
        clap: voice('tranceClap', 1, .55, .24, 'center', 'trance'),
        closed: voice('tranceClosed', 1, .32, .09, 'left', 'trance'),
        open: voice('tranceOpen', 1, .42, .27, 'right', 'trance'),
        rise: voice('tranceRise', 1, .31, 2.1, 'center', 'trance'),
    },
    chip: {
        kick: voice('bitKick', 3, .79, .22),
        snare: voice('bitSnare', 3, .39, .13),
        hat: voice('bitHat', 3, .3, .06, 'left'),
    },
}
