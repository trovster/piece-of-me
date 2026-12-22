#!/bin/sh
# Makes the sample photos from the originals in concepts/: npm run samples. Needs ImageMagick, and macOS for the sRGB profile.
# Converts to sRGB before stripping: two are in Apple's wider colours, and stripping also removes where they were taken.
set -e
cd "$(dirname "$0")/.."
srgb="/System/Library/ColorSync/Profiles/sRGB Profile.icc" out=public/assets/samples
make() {
  for photo in concepts/"$1"*; do
    magick "$photo" -auto-orient -profile "$srgb" -strip -resize '2048x2048>' -quality 82 "$out/$2.webp"
    magick "$out/$2.webp" -resize 360x480 -quality 78 "$out/$2-small.webp"
  done
}
make 4s6xblz piccadilly-circus &
make 1a19a4b reindeer-drive &
make xeMsZAo the-gherkin &
make 7584271 church-in-the-trees &
wait
