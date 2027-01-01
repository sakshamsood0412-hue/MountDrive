This folder is the local-first destination for the seven recorded CC0 audio files.
The binary assets are not embedded in this source archive because the build
workspace had no external network access. From the project root, run:

  npm run audio:fetch

See AUDIO_ASSET_LICENSES.md at the project root for per-file source and licence
provenance. The browser loader falls back to the listed public raw source URLs
if local files are absent and network access is available.
