# Ste-Batch Highlights _(Ste-Batch-Highlights)_

![Ste-Batch Highlights](AeroPreview/ui/assets/ste-batch-horizontal.svg)

Browse Steam Game Recording sessions and export individual highlights or batches of MP4 clips.

[Download the Windows x64 beta](https://github.com/sigmdotx/Ste-Batch-Highlights/releases/tag/v0.4.11-beta.1) · [Report an issue](https://github.com/sigmdotx/Ste-Batch-Highlights/issues)

Ste-Batch Highlights is the desktop app. The TypeScript backend retains its original npm package name, `steam_highlight_extractor`.

Choose a game and a session, jump to an event, and adjust the clip before exporting. A timeline can outlive the recording. When Steam has removed video segments, you can still review the events, but you can only export the footage that remains. The interface is in Spanish.

## Table of Contents

- [Security](#security)
- [Install](#install)
  - [Dependencies](#dependencies)
  - [Windows x64 portable](#windows-x64-portable)
  - [From source](#from-source)
- [Usage](#usage)
  - [Desktop](#desktop)
  - [CLI](#cli)
- [Development](#development)
- [Maintainers](#maintainers)
- [Contributing](#contributing)
- [License](#license)

## Security

The app reads local Steam files. Game metadata and artwork may be fetched from Steam. The optional Windows media tool download contacts GitHub.

Routine scans do not print Steam account IDs or paths. Desktop logs use fixed messages and known error codes. The portable build ignores the development debug flag. Commands entered in a terminal may remain in shell history or be echoed by npm.

Use clip sharing only on a trusted network. The selected MP4 files and their names travel over unencrypted HTTP. Compare the six digits on both devices before approving a browser. Close the sharing dialog to stop access.

## Install

### Dependencies

- Enable Steam Game Recording and keep the local recording files for the sessions you want to export.
- For development, use [Node.js](https://nodejs.org/) 24 and npm.
- The command line and media tests require [FFmpeg and FFprobe](https://ffmpeg.org/download.html) on `PATH`. Use a build with DASH input, libx264 and AAC encoding.

### Windows x64 portable

Download `Ste-Batch-Highlights-0.4.11-win-x64.zip` from the beta release. Extract the entire portable ZIP and open `Ste-Batch Highlights.exe`. Keep the folder together. This build is unsigned and includes Electron and the backend.

On startup the app checks its verified local copy, then looks for compatible tools on `PATH`. If needed, select **Descargar** to download [Gyan's FFmpeg 9.1 Essentials build](https://github.com/GyanD/codexffmpeg/releases/tag/9.1) from GitHub (114 MiB). Setup uses Windows `tar.exe`, verifies SHA-256 checksums for the archive and both executables, and keeps the tools and their license under `%LOCALAPPDATA%\Ste-Batch\bin\ffmpeg-9.1-essentials_build`. The system `PATH` stays unchanged.

Select **Ahora no** or close the download window to browse without exporting. Reopen the app to retry. Once installed, the tools work offline.

### From source

Open a terminal in the project root and run

```sh
npm ci
npm run build
```

## Usage

### Desktop

```sh
npm run ui
```

1. Open **Biblioteca** and choose a game and session with video.
2. Select an event or a point on the timeline. Adjust the start and end of the clip.
3. Export the selection and open **Exportados** to find the MP4. The app groups clips by account and game under the user's Videos folder in `Steam Highlights`.

For a lighter interface, enable **Rendimiento** under **Apariencia**. See the [desktop guide in Spanish](AeroPreview/aero/LEEME.md) for playback, sharing and diagnostics.

### CLI

Replace the example paths with local files. Keep the original segments beside the manifest in their Steam directory structure. Use a new output filename.

```sh
npm run probe -- "session.mpd"
npm run export -- "session.mpd" "clip.mp4" 6
```

The last argument is the duration in seconds. It defaults to six. See the [export guide in Spanish](docs/export.md).

Use `npm run events -- --list` for an event summary. Profiles are numbered for each run. Add `--include-account-id` only when a local consumer needs the Steam account ID. Keep that output private.

To export several events, list the timeline first, then replace the example IDs with IDs from that list.

```sh
npm run batch -- --timeline "timeline.json"
npm run batch -- --timeline "timeline.json" --events "1,2" --output "clips"
```

## Development

Run these checks after installing dependencies and building the backend.

```sh
npm run check
npm run check:licenses
npm test
npm run test:ui
npm run package:win
```

The last command writes a Windows x64 ZIP to `build/`. It requires curl and tar on Windows, or curl, unzip and zip on Linux. See the [Windows guide in Spanish](docs/windows-portable.md) for offline runtime selection and manual checks.

## Maintainers

[@sigmdotx](https://github.com/sigmdotx)

## Contributing

Questions, bug reports and pull requests are welcome through GitHub Issues and Pull Requests. Include the app version, operating system, steps to reproduce and expected result. Use synthetic fixtures and remove account IDs, usernames, private paths, recordings and sharing links from examples and screenshots.

Keep each pull request focused. Include the checks you ran and a regression test for bug fixes.

## License

[MIT](LICENSE) © 2026 sigmdotx

Third-party components retain their own licenses. See [Third-party notices](THIRD_PARTY_NOTICES.md) for the packaged libraries, Electron, Chromium and optional FFmpeg tools.
