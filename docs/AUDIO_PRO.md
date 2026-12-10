# Audio Pro mode

For music, DJ sets, instruments, podcasts with good mics: anything where the
browser's speech tuning hurts.

| | Normal (speech) | Audio Pro |
|---|---|---|
| Echo cancellation / noise suppression / auto gain | on (toggles in the panel) | off |
| Capture | browser default (usually mono) | stereo, 48 kHz requested |
| Opus | mono, 48 kbps, DTX on (silence sends nothing) | stereo, 96 / 128 / 192 / 256 kbps, DTX off, FEC on |
| Track hint | | `contentHint = 'music'` |

**Where:** ⚙ Camera → 🎙 AUDIO → 🎚 AUDIO PRO. The choice is saved per device
(`localStorage.sw_audio_pro`) and used again after a reload. Because echo
cancellation is off, the person must wear headphones, as the panel says.

**Who sees it:** the producer carries `appData.audioPro`. The server allows that
flag through, and the room roster marks the guest `audioPro: true`, shown as a
🎚 PRO chip in the people list so the host knows who is in Pro.

**End to end:** mediasoup forwards the stereo Opus unchanged (`sprop-stereo=1`),
and mediasoup-client answers `stereo=1` on every viewer's consumer, so viewers
decode stereo at the full bitrate. Per-guest ISO recordings copy the Opus
as-is. The program feed to RTMP and HLS is the host's stereo mix (Opus 128 kbps
to the bridge, then AAC 128 kbps out).

**Code:**
- `frontend/src/audioPro.js`: settings, getUserMedia constraints, produce options.
- `webrtc.js` `publishStream(stream, { audioPro })`.
- `OctCell.jsx`: own cell.
- `MediaConfigPanel.jsx`: the UI.
- `server/index.js` `produce`: the flag and the roster.
