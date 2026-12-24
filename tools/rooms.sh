#!/usr/bin/env bash
# Bake rooms one after another (each uses the whole GPU). Usage: tools/rooms.sh size samples [rooms...]
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
Z=$1; N=$2; shift 2; R=("$@"); [ ${#R[@]} = 0 ] && R=(library loft clinic cabin)
for r in "${R[@]}"; do "$B" -b --factory-startup -P tools/build_rooms.py -- $r --bake $Z $N 2>&1 | grep -E "^baked|^done|^unwrapped|Error|Traceback|line " | grep -v HIPEW; date +%T; done
