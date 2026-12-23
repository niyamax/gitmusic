import { useEffect, useRef, useState } from 'react'
import * as Tone from 'tone'

// Keep the original 1080x1920 recording layout and keyboard screenshot.
export function useCapture(profile, activeCol, activeNotes, styleLabel) {
    const canvasRef = useRef(null)
    const capture = useRef(null)
    const [recording, setRecording] = useState(false)
    const { username, data } = profile || {}
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !data) return;

        const ctx = canvas.getContext('2d');

        // Colors from CSS variables (exact match)
        const colors = {
            bg: '#0d0d0d',
            accent: '#f23400',
            text: '#aaaaaa',
            textDim: '#555555',
            textBright: '#ffffff',
            accentCyan: '#66cccc',
            accentYellow: '#dcdcaa',
            success: '#4ec9b0',
            level0: '#1a1a1a',
            level1: '#0e4429',
            level2: '#006d32',
            level3: '#26a641',
            level4: '#39d353',
        };

        // HQ resolution (3x scale for 1080p)
        const scale = 3;
        const CELL_SIZE = 10 * scale;
        const GAP = 3 * scale;

        // Full HD portrait (1080x1920)
        const canvasWidth = 1080;
        const canvasHeight = 1920;

        if (canvas.width !== canvasWidth) canvas.width = canvasWidth;
        if (canvas.height !== canvasHeight) canvas.height = canvasHeight;

        // Mobile CSS layout (consistent spacing throughout)
        // All content uses same horizontal padding from canvas edge
        const contentPadding = 16 * scale;  // 1rem - consistent for all elements
        const contentWidth = canvasWidth - contentPadding * 2;

        // Fieldset internal padding (matches mobile .header-fieldset padding)
        const fieldsetPaddingX = 16 * scale;  // 1rem
        const fieldsetPaddingY = 16 * scale;  // 0.75rem -> increased for breathing room

        // Vertical spacing (matches mobile CSS)
        const headerContentGap = 16 * scale;  // 1rem gap between ASCII and subtitle
        const fieldsetMarginBottom = 32 * scale;  // spacing after header
        const statusMarginTop = 8 * scale;  // 0.5rem
        const graphMarginTop = 24 * scale;  // 1.5rem

        // Font sizes
        const asciiFontSize = 9 * scale;
        const subtitleFontSize = 14 * scale;
        const commandFontSize = 15 * scale;
        const statusFontSize = 14 * scale;
        const legendTitleSize = 16 * scale;
        const legendVersionSize = 12 * scale;

        // Calculate fieldset content height
        const asciiLineHeight = asciiFontSize * 1.2;
        const asciiHeight = 4 * asciiLineHeight;
        const subtitleLineHeight = subtitleFontSize * 1.3;
        const subtitleLines = 2;  // "Turn your GitHub/GitLab contributions" + "into music"
        const subtitleHeight = subtitleLines * subtitleLineHeight;
        const fieldsetContentHeight = asciiHeight + headerContentGap + subtitleHeight;
        const fieldsetHeight = fieldsetPaddingY * 2 + fieldsetContentHeight;

        // Calculate total content height for vertical centering
        const commandLineHeight = commandFontSize;
        const statusLineHeight = statusFontSize;
        const gridHeight = 7 * (CELL_SIZE + GAP);

        const totalContentHeight =
            fieldsetHeight +
            fieldsetMarginBottom +
            commandLineHeight +
            statusMarginTop +
            statusLineHeight +
            graphMarginTop +
            gridHeight;

        // Vertical offset to center content
        const offsetY = (canvasHeight - totalContentHeight) / 2;

        // Background
        ctx.fillStyle = colors.bg;
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);

        let currentY = offsetY;

        // ===== FIELDSET HEADER =====
        const fieldsetX = contentPadding;
        const fieldsetWidth = contentWidth;

        // Fieldset border
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = scale;
        ctx.beginPath();
        ctx.roundRect(fieldsetX, currentY, fieldsetWidth, fieldsetHeight, 4 * scale);
        ctx.stroke();

        // Measure legend text widths dynamically
        const titleFont = `bold ${legendTitleSize}px monospace`;
        const versionFont = `${legendVersionSize}px monospace`;
        ctx.font = titleFont;
        const titleText = 'GitMusic';
        const titleWidth = ctx.measureText(titleText).width;
        ctx.font = versionFont;
        const versionText = 'v1.0.0';
        const versionWidth = ctx.measureText(versionText).width;
        const legendGap = 8 * scale;
        const legendPaddingH = 8 * scale;
        const totalLegendWidth = titleWidth + legendGap + versionWidth + legendPaddingH * 2;

        // Legend position (inside fieldset border, with margin from left edge)
        const legendX = fieldsetX + fieldsetPaddingX;
        const legendY = currentY - legendVersionSize / 2;

        // Legend background (covers border)
        ctx.fillStyle = colors.bg;
        ctx.fillRect(legendX - legendPaddingH, legendY - legendVersionSize / 2, totalLegendWidth, legendTitleSize + 4 * scale);

        // Legend text: "GitHub Music v1.0.0"
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = colors.accent;
        ctx.font = titleFont;
        ctx.fillText(titleText, legendX, currentY);
        ctx.fillStyle = colors.textDim;
        ctx.font = versionFont;
        ctx.fillText(versionText, legendX + titleWidth + legendGap, currentY);
        ctx.textBaseline = 'alphabetic';

        // ASCII art (centered within fieldset content area)
        const fieldsetContentTop = currentY + fieldsetPaddingY;
        ctx.fillStyle = colors.accent;
        ctx.font = `${asciiFontSize}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.globalAlpha = 0.8;
        const asciiLines = [
            '   ♫       ♪',
            ' ▄ █ ▄ █ ▄ █',
            ' █ █ █ █ █ █',
            ' ▀ ▀ ▀ ▀ ▀ ▀'
        ];
        const fieldsetCenterX = fieldsetX + fieldsetWidth / 2;
        asciiLines.forEach((line, i) => {
            ctx.fillText(line, fieldsetCenterX, fieldsetContentTop + i * asciiLineHeight);
        });
        ctx.globalAlpha = 1;

        // Subtitle (centered within fieldset, wrapped to two lines)
        const subtitleY = fieldsetContentTop + asciiHeight + headerContentGap;
        ctx.fillStyle = colors.accent;
        ctx.font = `bold ${subtitleFontSize}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('Turn your GitHub/GitLab contributions', fieldsetCenterX, subtitleY);
        ctx.fillText('into music', fieldsetCenterX, subtitleY + subtitleLineHeight);
        ctx.textBaseline = 'alphabetic';

        currentY += fieldsetHeight + fieldsetMarginBottom;

        // ===== COMMAND LINE (left-aligned with content padding) =====
        ctx.textAlign = 'left';
        ctx.fillStyle = colors.accentCyan;
        ctx.font = `${commandFontSize}px monospace`;
        const cmdX = contentPadding;
        ctx.fillText('$', cmdX, currentY);

        ctx.fillStyle = colors.accentYellow;
        const promptWidth = ctx.measureText('$ ').width;
        ctx.fillText('gitmusic fetch', cmdX + promptWidth, currentY);

        ctx.fillStyle = colors.textBright;
        const cmdWidth = ctx.measureText('gitmusic fetch ').width;
        ctx.fillText(username, cmdX + promptWidth + cmdWidth, currentY);

        currentY += commandLineHeight + statusMarginTop;

        // ===== STATUS MESSAGE (left-aligned with content padding) =====
        ctx.fillStyle = colors.success;
        ctx.font = `${statusFontSize}px monospace`;
        ctx.textAlign = 'left';
        const position = activeCol < 0 ? '52 weeks' : 'W' + String(activeCol + 1).padStart(2, '0') + '/52';
        ctx.fillText(position + ' · ' + styleLabel, contentPadding, currentY);

        currentY += statusLineHeight + graphMarginTop;

        // ===== CONTRIBUTION GRID =====
        const gridTotalWidth = data.weeks.length * (CELL_SIZE + GAP);
        const visibleWidth = contentWidth;

        // Calculate scroll offset to center active column
        let scrollOffset = 0;
        if (activeCol !== null && gridTotalWidth > visibleWidth) {
            const activeX = activeCol * (CELL_SIZE + GAP);
            const centerOffset = visibleWidth / 2 - CELL_SIZE / 2;
            scrollOffset = Math.max(0, Math.min(activeX - centerOffset, gridTotalWidth - visibleWidth));
        }

        // Clip region for grid
        ctx.save();
        ctx.beginPath();
        ctx.rect(contentPadding, currentY, visibleWidth, gridHeight + 5 * scale);
        ctx.clip();

        // Draw Grid with scroll offset
        data.weeks.forEach((week, wIndex) => {
            const x = contentPadding + wIndex * (CELL_SIZE + GAP) - scrollOffset;

            // Skip if outside visible area
            if (x + CELL_SIZE < contentPadding || x > canvasWidth - contentPadding) return;

            if (activeCol === wIndex) {
                ctx.strokeStyle = colors.accent;
                ctx.lineWidth = 3;
                ctx.strokeRect(x - 3, currentY + 2, CELL_SIZE + 6, gridHeight - GAP + 2);
            }
            week.days.forEach((day, dIndex) => {
                const y = currentY + dIndex * (CELL_SIZE + GAP);

                // Determine Color
                let color = colors.level0;
                if (day.level === 1) color = colors.level1;
                if (day.level === 2) color = colors.level2;
                if (day.level === 3) color = colors.level3;
                if (day.level === 4) color = colors.level4;

                // Playing Highlight
                if (activeCol === wIndex && activeNotes.includes(dIndex)) {
                    color = colors.textBright;
                    ctx.shadowColor = colors.textBright;
                    ctx.shadowBlur = 12 * scale;
                } else {
                    ctx.shadowBlur = 0;
                }

                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.roundRect(x, y, CELL_SIZE, CELL_SIZE, 2 * scale);
                ctx.fill();
            });
        });

        ctx.restore();
        ctx.shadowBlur = 0;

        // ===== FOOTER WITH PRODUCTION LINK =====
        ctx.fillStyle = colors.textDim;
        ctx.font = `${13 * scale}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`gitmusic.niyasv.com`, canvasWidth / 2, canvasHeight - 40 * scale);

    }, [data, activeCol, activeNotes, username, styleLabel]);

    useEffect(() => () => {
        const active = capture.current
        if (active) {
            active.recorder.onstop = null
            active.recorder.stop()
            active.close()
        }
    }, [])

    function startRecording() {
        if (capture.current) return
        const video = canvasRef.current.captureStream(30)
        const audio = Tone.getContext().createMediaStreamDestination()
        const destination = Tone.getDestination()
        destination.connect(audio)
        const stream = new MediaStream([...video.getTracks(), ...audio.stream.getTracks()])
        function close() {
            destination.disconnect(audio)
            stream.getTracks().forEach(track => track.stop())
        }
        try {
            const mimeType = ['video/mp4; codecs=h264,aac', 'video/mp4', 'video/webm; codecs=vp9', 'video/webm']
                .find(type => MediaRecorder.isTypeSupported(type))
            const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8000000 })
            const chunks = []
            recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
            recorder.onstop = async () => {
                close()
                const ext = recorder.mimeType.includes('mp4') ? 'mp4' : 'webm'
                const file = new File(chunks, 'git-music-' + username + '.' + ext, { type: 'video/' + ext })
                if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
                    try {
                        await navigator.share({ files: [file], title: 'Git Music' })
                        return
                    } catch { /* Fall back to a download. */ }
                }
                const url = URL.createObjectURL(file)
                download(url, file.name)
                setTimeout(() => URL.revokeObjectURL(url), 1000)
            }
            recorder.start()
            capture.current = { recorder, close }
            setRecording(true)
        } catch (error) {
            close()
            throw error
        }
    }

    function stopRecording() {
        capture.current?.recorder.stop()
        capture.current = null
        setRecording(false)
    }

    function screenshot() {
        download(canvasRef.current.toDataURL(), 'git-music-preview-' + username + '.png')
    }

    return { canvasRef, recording, startRecording, stopRecording, screenshot }
}

function download(href, filename) {
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = filename
    anchor.click()
}
