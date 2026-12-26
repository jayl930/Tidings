#!/bin/sh
# Puts the eyes (e2e/lib/eyes.mjs) and the hurried user for the real Gmail (e2e/live/keys.js) into one file to be pasted into
# a tab. No node is needed for it. Usage: sh e2e/live/make.sh live-keys.js
set -e
here=$(cd "$(dirname "$0")" && pwd)
{
  sed -n '1,/\*\/$/p' "$here/keys.js"
  echo '(() => {'
  sed 's/^export function eyes/function eyes/' "$here/../lib/eyes.mjs"
  echo 'eyes();'
  echo '})();'
  sed '1,/\*\/$/d' "$here/keys.js"
} | tee "$1" | wc -c
