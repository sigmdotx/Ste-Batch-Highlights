# Third-party notices for Ste-Batch Highlights

The MIT license in the source repository covers the original project code. The portable build includes that license as `LICENSE-Ste-Batch.txt`. Keep all third-party notices when redistributing it.

## Desktop runtime

[Electron 45.8.2](https://github.com/electron/electron/releases/tag/v45.8.2) ships under MIT. The original Electron license remains in `LICENSE` at the root of the portable folder. Its bundled Chromium and third-party notices remain in `LICENSES.chromium.html`. These cover components of the runtime, including its own FFmpeg library. The runtime archive is verified against Electron's published checksum during packaging. See the [Electron source](https://github.com/electron/electron/tree/v45.8.2) and [Chromium sources](https://chromium.googlesource.com/chromium/src/).

## Application dependencies

The portable build includes a generated `THIRD_PARTY_LICENSES.txt` containing the versions and license texts of the runtime npm packages. Original package notices remain under `resources/app/node_modules`, including the separate Google notice in `protobufjs/google/LICENSE`.

Four npm distributions declare MIT without including a top-level license file. These copies were taken from the upstream projects.

- [Nodable flexible-output-builders](https://github.com/nodable/flexible-output-builders/blob/main/LICENSE) covers `@nodable/base-output-builder` and `@nodable/compact-builder`. [Nodable val-parsers](https://github.com/nodable/val-parsers/blob/main/LICENSE) covers `@nodable/entities`. Both repositories provide the same text, saved in `licenses/nodable.txt`.
- [Kazuhiko Arase's QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator/blob/master/LICENSE) covers `qrcode-generator`. See `licenses/qrcode-generator.txt`. Individual source files carry additional 2011 and 2016 copyright dates.

Run `npm run check:licenses` after `npm ci` to check declared licenses in the lockfile and the installed production packages. The generated inventory is in `build/THIRD_PARTY_LICENSES.txt`. The Windows packager repeats the check against the staged production installation.

## Optional FFmpeg and FFprobe executables

The desktop application runs external programs as separate processes. It can use a compatible local installation or download [Gyan's FFmpeg 9.1 Essentials](https://github.com/GyanD/codexffmpeg/releases/tag/9.1) directly from the publisher after confirmation. The two executable files are absent from the portable ZIP. This static build is distributed under GPLv3 according to [Gyan's build information](https://www.gyan.dev/ffmpeg/builds/). Its license is extracted next to the downloaded build's bin directory.

Consult [FFmpeg licensing](https://ffmpeg.org/legal.html) and [FFmpeg sources](https://ffmpeg.org/download.html) for further information. Before hosting a copy of a third-party binary, check the obligations for that exact build, including corresponding source and build instructions.

## Steam and media

Steam is a trademark of Valve Corporation. This independent project has no affiliation with Valve. Game artwork, recordings and trademarks retain their respective ownership. This project license grants no rights to third-party media. This inventory checks declared licenses and notices. It does not establish authorship, trademark clearance or patent rights.
