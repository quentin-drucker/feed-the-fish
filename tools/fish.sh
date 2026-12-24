#!/usr/bin/env bash
# Build all fish in parallel, with portraits. Usage: tools/fish.sh [preview_dir] [species...]
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
P="$1"; shift
S=("$@"); [ ${#S[@]} = 0 ] && S=(clownfish yellow-tang blue-tang royal-gramma neon-tetra angelfish discus goldfish corydoras betta)
printf '%s\n' "${S[@]}" | xargs -P 5 -I{} "$B" -b --factory-startup -P tools/build_fish.py -- {} --portraits ${P:+--preview "$P"} 2>&1 | grep -E "^built|Error|error|Traceback|line "
