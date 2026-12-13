"""Offline paint and shared quantized height samples; no Blender or network required."""
import array
import sys
from pathlib import Path

from rules import load_inputs, paint, relief_function

W,H = 1440,600
at, meters = load_inputs()
relief = relief_function("sculpted",at,meters)
out = Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
heights = array.array("H")
for y in range(H+1):
    row = [round(relief(-160+x/4,84-y/4)*4096) for x in range(W)]
    heights.extend(row + row[:1])
if sys.byteorder != "little":
    heights.byteswap()
(out/"height.raw").write_bytes(heights.tobytes())
print("Shared world heights:",len(heights),flush=True)
pixels = bytearray(W*H*4)
for y in range(H):
    for x in range(W):
        rgb=paint(-160+(x+.5)/4,84-(y+.5)/4,at,meters)
        offset=(y*W+x)*4
        pixels[offset:offset+4]=bytes((*rgb,255))
(out/"paint.raw").write_bytes(pixels)
print("World matte paint:",W,H,flush=True)
