#!/bin/zsh
# Split a song into instrument stems with Demucs (six-stem model), for the library build.
# Usage: scripts/separate.sh <audio file> [output folder]   (default: testset/stems)
#
# Writes <output>/<song name>/{drums,bass,vocals,guitar,keys,synth}.wav. Demucs names two stems
# differently: its "piano" is the keys role here and its "other" is the synth role (ADR 12).
#
# Demucs is not a dependency of this project. Install it yourself (`python3 -m pip install demucs`);
# the first run downloads the model weights. Check the weights' licence before shipping anything
# made from them.
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <audio file> [output folder]" >&2
  exit 2
fi
input=$1
out=${2:-testset/stems}
name=${${input:t}:r}

if ! command -v demucs >/dev/null; then
  echo "demucs is not installed. Install it with: python3 -m pip install demucs" >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
demucs --name htdemucs_6s --out "$work" "$input"

mkdir -p "$out/$name"
src="$work/htdemucs_6s/$name"
for stem in drums bass vocals guitar; do
  mv "$src/$stem.wav" "$out/$name/$stem.wav"
done
mv "$src/piano.wav" "$out/$name/keys.wav"
mv "$src/other.wav" "$out/$name/synth.wav"
echo "Stems written to $out/$name/"
