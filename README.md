# Origin

Turn any recording into a drum kit. Drop in a voice note, a field recording or a loop, and Origin cuts a kick, a snare, an 808 and one wildcard out of it, then shapes each into a playable one-shot. Ask for more in plain words, like "dark brass D4 850 ms" or "gritty 808 in F1, 2s", and arrange the lot into an eight-bar loop.

- **Hear every step.** Follow each sound from the raw cut through trim, speed, bend, tone and finish, and compare any insert with what went into it.
- **Real LUNA processing.** On the web, every sound is printed through LUNA's own engine, with the LUNA Channel EQ and a second insert picked to suit it.
- **Take it into LUNA.** Export WAVs, stems and MIDI, or send a finished sound to a new LUNA session with the EQ left editable.
- **Share it.** Record a vertical video of the arrangement, ready for socials.
- **Stays on your machine.** Your recording is analysed and processed locally, never uploaded.

## Sample Lab

In an isolated browser, a private LUNA WASM session renders the LUNA Channel EQ and a second insert chosen by sound type, energy in the last quarter, high-frequency content and peak-to-RMS ratio. Available inserts include Gate, LUNA Channel, Precision De-Esser, Precision Enhancer Hz and kHz, Precision EQ Compressor, Precision Maximizer and LUNA Channel Reverb. Each bounce is peak-normalised and trimmed to the one-shot length. Only successful passes appear in Finish. Select an insert and press Hear input to compare.

Play journey follows one cut from the recording. A single forward read head preserves the opening through the first 2.5% of cumulative input energy at recorded speed. Subsequent filtering, dynamics and envelopes affect the whole signal. There is no dry layer added back at the end.

The standalone HTML and desktop add-on generate their WAVs locally without the LUNA Channel EQ. Inside desktop LUNA, New LUNA session + EQ sends the finished WAV to a new session and applies an editable insert there. The desktop route uses the LUNA Channel EQ, or LUNA Channel's Equalizer module where that is what LUNA has. It does not change the exported WAV.

Open index.html or run `node build.cjs` for a self-contained file for Sample Lab. The lab starts empty. Drop an audio file anywhere or click the empty visualiser to choose one. Kick, snare and 808 are followed by a random fourth sound. The circular arrows give any sound a new take while preserving its selection. The dice button changes the fourth instrument. Brass is available from the quick requests. Change file replaces the kit. The first eight seconds are analyzed locally, with stereo sources downmixed to mono. Download any work you need before replacing the sound or closing the page.

Each sound ranks short windows for rising energy, high-frequency edges, sustained body or decay. The search favours parts away from the other cuts and recent takes of that type. Short or uniform recordings can yield overlapping cuts. The dark marks above the input trace show anchor positions. The highlighted range shows the active cut and the narrow mark shows the frames in use. The source times follow the exact selection through the remaining operations.

Requests use local recipes for kick, snare, 808, brass, hi-hat, clap, tom, bell, pad, pluck, riser and lead. Try “dark brass D4 850 ms”, “reverse bell”, or “gritty 808 in F1, 2s”. Extra unrecognized modifiers have no effect. Duration is limited to 80 ms through 6 s. The samples are original processing plus synthesis, not isolated instruments from the input.

Download checked one-shots as WAV or use Arrange to sequence them. This plays the selected buffers with pitch and duration changes. Export the eight-bar mix, stems and MIDI, or record a vertical preview in Chrome. Keep the tab visible during video recording. The source filename and sample names appear in the video. The lab exports mono audio duplicated to stereo at 44.1 kHz / 16 bit for import into LUNA.

Trim sets the start. Speed changes playback in steps of at most eight semitones. Bend eases the playback rate away from the original speed. Both read the trimmed source with linear interpolation. The head stops at the end of the cut and any unused frames remain silent. Tone applies filters and drive. Finish includes available LUNA inserts, an envelope and optional echo or reversal.

Save steps includes intermediate WAVs and Source.json with zero-based frame ranges and processing settings. Run python3 Trace/verify.py in the unpacked folder to check the speed and bend samples against the trimmed source and the recorded read coordinates. This check ends before Tone.

The header opens a Spark overview before import. The arrangement offers a mix tip and an optional Spark Monthly partner link. LUNA plug-in authorisations are a proxy only. Web users can suppress the link locally. The Impact partner is inherited from the reference apps and requires production confirmation. Run `node signal-check.cjs` for mock host checks and a three-source listening comparison.

## For developers

For a local preview run `python3 preview.py 8842`. Open http://127.0.0.1:8842/ in Chrome. When working from source, pass an existing LUNA web runtime directory as a second argument, e.g. `python3 preview.py 8842 /path/to/__engine`. The server sets isolation headers for the web engine.

Run `npm ci && npm test` in this directory with Chrome installed. Run `node lab-check.cjs file:///path/to/Origin.html` for a bundled-file test.

## Universe Sites

The raw page boots WASM on hosted HTTPS. It resolves major version 1 from the same origin at `/apps/luna/wasm/latest.json` and falls back to `1_0_0_17`. Local previews, explicit engine or port settings and eject metadata use SDK selection. Keep both isolation headers enabled.

Run `npm test` for routing tests. With desktop LUNA closed, run `npm run test:hosted` against staging. Set TEST_PORT to the local HTTPS proxy port to test raw files before release. The proxy must mount this directory at `/sites/com.cp.origin/` and forward `/apps/` to staging. Set FAIL_INDEX=1 to exercise the fallback. The test imports a synthetic fixture, prints four sounds, measures playback and checks for moving waveforms and unexpected WebSockets.

Package with `npx ua-builder pack . --out ../Origin.lunaaddon` and attach the archive to the versioned GitHub release.
