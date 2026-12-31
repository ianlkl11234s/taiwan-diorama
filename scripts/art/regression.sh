#!/usr/bin/env bash
set -eu
export DIORAMA_EGL=1 DIORAMA_URL=${BASE:-http://127.0.0.1:4386}
out=work/art-direction/reports
mkdir -p "$out"
log="$out/regression.log"
: >"$log"
status=0
for name in twilight light_rig outdoor_light shadow_rig city_motion crossings movie replay camera_floor compose snow facades lowroof vernacular rooftops signs vegetation transit road_details shapes alive farmland ui_modes print; do
  if node "scripts/verify/verify_$name.mjs" >>"$log" 2>&1; then echo "pass $name"; else echo "failed $name"; status=1; fi
done
for name in solar palette craft air; do
  if node "scripts/art/$name-test.mjs" >>"$log" 2>&1; then echo "pass $name"; else echo "failed $name"; status=1; fi
done
exit "$status"
