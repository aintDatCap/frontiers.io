"""Approved sculpted look-development rules, shared by Blender and offline generation."""
import array
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REGIONS = {"alps": (0, 40, 20, 52), "north-sea": (-7, 48, 15, 60), "mediterranean": (9, 29, 33, 43)}
# grid intervals per degree, DEM filter radius, crest retention, height scale, exponent
STYLES = {"sculpted": (4, 1, .64, 10., .80), "restrained": (2, 3, .25, 6., .92)}
PALETTE = {
    "plains": (166, 173, 145), "forest": (120, 139, 113),
    "jungle": (110, 135, 111), "mountain": (166, 173, 145),
    "desert": (194, 178, 139), "marsh": (137, 156, 140),
    "urban": (166, 173, 145),
}


def load_inputs():
    data = json.loads((ROOT / "public/map.json").read_text())
    raster = data["raster"]
    ids = array.array("i")
    runs = raster["runs"]
    for i in range(0, len(runs), 2):
        ids.extend(array.array("i", [runs[i]]) * runs[i + 1])
    provinces = {p["id"]: p["terrain"] for p in data["provinces"]}
    dem = array.array("H")
    dem.frombytes((ROOT / "public/elevation.bin").read_bytes())
    if sys.byteorder != "little":
        dem.byteswap()

    def at(lon, lat):
        x = int(((lon + 180) % 360) / 360 * raster["width"])
        y = max(0, min(raster["height"] - 1, int((84 - lat) / 150 * raster["height"])))
        return provinces[ids[y * raster["width"] + x]]

    def meters(lon, lat):
        x, y = ((lon + 180) % 360) * 4 - .5, max(0, min(599, (84 - lat) * 4 - .5))
        ix, iy = math.floor(x), math.floor(y)
        fx, fy = x - ix, y - iy
        a, b = dem[iy * 1440 + ix % 1440], dem[iy * 1440 + (ix + 1) % 1440]
        c, d = dem[min(599, iy + 1) * 1440 + ix % 1440], dem[min(599, iy + 1) * 1440 + (ix + 1) % 1440]
        return (a * (1-fx) + b * fx) * (1-fy) + (c * (1-fx) + d * fx) * fy

    return at, meters


def smoothstep(lo, hi, value):
    t = max(0, min(1, (value-lo)/(hi-lo)))
    return t*t*(3-2*t)


def mix(a, b, t):
    return tuple(x*(1-t)+y*t for x, y in zip(a,b))


def paint(lon, lat, at, meters):
    total = [0.,0.,0.]
    weight = 0.
    for dy in (-.5,0,.5):
        for dx in (-.5,0,.5):
            base = PALETTE.get(at(lon+dx,lat+dy))
            if base is None:
                continue
            w = 1 if dx or dy else 2
            for c in range(3):
                total[c] += base[c]*w
            weight += w
    base = tuple(v/weight for v in total) if weight else PALETTE["plains"]
    m = meters(lon,lat)
    base = mix(base, (140,139,130), smoothstep(700,2100,m)*.86)
    base = mix(base, (216,222,217), smoothstep(2200,3600,m)*.9)
    return tuple(round(v) for v in base)


def relief_function(style, at, meters):
    _, radius, crest, maximum, power = STYLES[style]
    kernel = [(dx,dy,math.exp(-(dx*dx+dy*dy)/max(1,radius*radius))) for dy in range(-radius,radius+1) for dx in range(-radius,radius+1)]
    norm = sum(w for _,_,w in kernel)

    def relief(lon, lat):
        if at(lon,lat) == "sea":
            return 0.
        average = sum(meters(lon+dx/4,lat+dy/4)*w for dx,dy,w in kernel)/norm
        m = average*(1-crest)+meters(lon,lat)*crest
        return maximum*(max(0,min(6000,m))/6000)**power

    return relief
