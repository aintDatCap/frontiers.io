#!/usr/bin/env python3
"""Import locally owned HOI3 data; requires Pillow."""

import argparse
import csv
import json
import re
from datetime import date as calendar_date
from math import isfinite
from pathlib import Path
from collections import defaultdict
from PIL import Image

TOKEN = re.compile(r'"(?:\\.|[^"\\])*"|#[^\n]*|[{}=]|[^\s{}=#]+')
DATE = re.compile(r"\d+\.\d+\.\d+$")


def parse(text):
    tokens = [t.strip('"') for t in TOKEN.findall(text) if not t.startswith("#")]
    i = 0

    def block():
        nonlocal i
        result = []
        while i < len(tokens):
            key = tokens[i]
            i += 1
            if key == "}":
                return result
            if i < len(tokens) and tokens[i] == "=":
                i += 1
                if i == len(tokens):
                    raise ValueError("missing value")
                value = tokens[i]
                i += 1
                result.append((key, block() if value == "{" else value))
            else:
                result.append((None, key))
        return result

    return block()


def snapshot(entries, date=(1936, 1, 1)):
    result = {}
    dated = []
    for key, value in entries:
        if key and DATE.fullmatch(key) and isinstance(value, list):
            when = tuple(map(int, key.split(".")))
            if when <= date:
                dated.append((when, value))
        elif key is not None:
            result[key] = value
    for _, value in sorted(dated, key=lambda x: x[0]):
        result.update(snapshot(value, date))
    return result


def read(path):
    return path.read_text(encoding="cp1252", errors="replace").lstrip("\ufeff")


def rows(path):
    return csv.reader(read(path).splitlines(), delimiter=";")


# Only map types that have an explicit runtime counterpart. Unsupported types
# (e.g. carriers, transports, AA, police, mechanized) are not invented.
BRIGADE_TYPES = {
    "infantry_brigade": ("land", "infantry"),
    "armor_brigade": ("land", "armor"),
    "motorized_brigade": ("land", "motorized"),
    "artillery_brigade": ("land", "artillery"),
    "militia_brigade": ("land", "militia"),
    "bergsjaeger_brigade": ("land", "mountain"),
    "mountain_brigade": ("land", "mountain"),
    "engineer_brigade": ("land", "engineer"),
    "anti_tank_brigade": ("land", "anti_tank"),
    "cavalry_brigade": ("land", "cavalry"),
    "paratrooper_brigade": ("land", "paratrooper"),
    "marine_brigade": ("land", "marine"),
    "hq_brigade": ("hq", "hq"),
    "interceptor": ("air", "fighter"),
    "multi_role": ("air", "fighter"),
    "tactical_bomber": ("air", "bomber"),
    "strategic_bomber": ("air", "bomber"),
    "cas": ("air", "bomber"),
    "naval_bomber": ("air", "bomber"),
    "destroyer": ("naval", "destroyer"),
    "light_cruiser": ("naval", "cruiser"),
    "heavy_cruiser": ("naval", "cruiser"),
    "battleship": ("naval", "battleship"),
    "submarine": ("naval", "submarine"),
}
HQ_BLOCKS = {"theatre", "theater", "armygroup", "army_group", "army", "corps"}
UNIT_BLOCKS = HQ_BLOCKS | {"division", "air", "airwing", "navy", "fleet"}
COMPONENT_BLOCKS = {"regiment", "brigade", "wing", "ship"}


def parse_date(value):
    try:
        if isinstance(value, tuple):
            return calendar_date(*value)
        return calendar_date.fromisoformat(value)
    except (ValueError, TypeError):
        raise ValueError("date must be a valid YYYY-MM-DD") from None


def percent(value, default=100):
    try:
        n = float(value)
        if not isfinite(n) or n < 0:
            return default
        return min(100, n * 100 if n <= 1 else n)
    except (TypeError, ValueError):
        return default


def import_oob(paths, countries, provinces, when):
    units, skipped = [], defaultdict(int)
    # Match exact dated files, or a year-only filename on January 1.
    # An explicit country-history oob reference takes precedence.
    valid = {pid for pid, p in provinces.items() if p.get("pixels", 0) > 0}
    candidates = defaultdict(list)
    for p in paths:
        match = re.fullmatch(
            r"([A-Z0-9]{3})[_ -](\d{4})(?:[._-](\d{1,2})[._-](\d{1,2}))?", p.stem
        )
        if match:
            tag, year, month, day = match.groups()
            if (int(year), int(month or 1), int(day or 1)) == (
                when.year,
                when.month,
                when.day,
            ):
                candidates[tag].append((0 if month else 1, p))

    def visit(entries, tag, inherited, parent):
        for key, block in entries:
            if key not in UNIT_BLOCKS or not isinstance(block, list):
                continue
            fields = dict(block)
            raw_location = fields.get("location", inherited)
            try:
                location = int(raw_location)
            except (TypeError, ValueError):
                location = None
            if location not in valid:
                location = None
            components = []
            for name, value in block:
                if name not in COMPONENT_BLOCKS or not isinstance(value, list):
                    continue
                component = dict(value)
                mapped = BRIGADE_TYPES.get(str(component.get("type", "")).lower())
                if mapped:
                    components.append((mapped, percent(component.get("strength"))))
                else:
                    skipped["unknownBrigadeType"] += 1
            if key in HQ_BLOCKS:
                # A located command node preserves hierarchy; no unlocated HQ
                # is synthesized. Descendants can still have explicit locations.
                kind = "hq"
                components = [c for c in components if c[0][0] == kind]
                if not components:
                    components = [(("hq", "hq"), 100)]
            else:
                kind = (
                    "air"
                    if key in {"air", "airwing"}
                    else "naval"
                    if key in {"navy", "fleet"}
                    else "land"
                )
                skipped["incompatibleComponents"] += sum(
                    c[0][0] != kind for c in components
                )
                components = [c for c in components if c[0][0] == kind]
            next_parent = parent
            if components and location is not None:
                unit_id = len(units) + 1
                strength = percent(
                    fields.get("strength"),
                    sum(c[1] for c in components) / len(components),
                )
                units.append(
                    dict(
                        id=unit_id,
                        name=str(fields.get("name", key)),
                        tag=tag,
                        province=location,
                        kind=kind,
                        brigades=[c[0][1] for c in components],
                        strength=strength,
                        organization=percent(
                            fields.get("organisation", fields.get("organization"))
                        ),
                        supply=100,
                        fuel=100,
                        order=[],
                        progress=0,
                        parent=parent,
                        experience=0,
                    )
                )
                if kind == "hq":
                    next_parent = unit_id
            elif components:
                skipped["missingLocation"] += 1
            else:
                skipped["emptyFormation"] += 1
            visit(block, tag, location, next_parent)

    for tag, country in sorted(countries.items()):
        reference = country["history"].get("oob")
        matching = []
        if isinstance(reference, str):
            # Resolve only among discovered files, not arbitrary paths.
            name = Path(reference.replace("\\\\", "/")).name
            matching = [p for p in paths if p.name == name or p.stem == name]
        if not matching:
            matching = [p for _, p in sorted(candidates[tag])]
        if not matching:
            skipped["noMatchingOob"] += 1
            continue
        try:
            visit(parse(read(matching[0])), tag, None, None)
        except (ValueError, OSError, RecursionError):
            skipped["unparseableOob"] += 1
    return units, dict(skipped)


def run(base, expansion, out, date=(1936, 1, 1), include_oob=False):
    when = parse_date(date)
    snapshot_date = (when.year, when.month, when.day)
    roots = [base] + ([expansion] if expansion else [])

    def files(folder, pattern):
        found = {}
        for root in roots:
            for p in sorted((root / folder).rglob(pattern)):
                found[p.relative_to(root / folder)] = p
        return [found[k] for k in sorted(found)]

    def asset(name, required=True):
        for root in reversed(roots):
            p = root / name
            if p.is_file():
                return p
        if required:
            raise FileNotFoundError(name)

    colors, provinces = {}, {}
    for row in rows(asset("map/definition.csv")):
        if len(row) < 4 or not row[0].strip().isdigit():
            continue
        pid = int(row[0])
        rgb = tuple(map(int, row[1:4]))
        if not 0 < pid < 2**24 or pid in provinces or rgb in colors:
            raise ValueError(f"invalid or duplicate definition: {pid}")
        colors[rgb] = pid
        provinces[pid] = {"id": pid, "name": row[4] if len(row) > 4 else str(pid)}
    localization = {}
    for p in files("localisation", "*.csv"):
        for row in rows(p):
            if len(row) > 1 and row[1]:
                localization[row[0]] = row[1]
    for pid, province in provinces.items():
        province["name"] = localization.get("PROV" + str(pid), province["name"])
    countries = {}
    for p in files("history/provinces", "*.txt"):
        match = re.match(r"(\d+)", p.name)
        if match and int(match[1]) in provinces:
            provinces[int(match[1])]["history"] = snapshot(
                parse(read(p)), snapshot_date
            )
    for p in files("history/countries", "*.txt"):
        tag = p.name[:3]
        if re.fullmatch("[A-Z0-9]{3}", tag):
            countries[tag] = {
                "name": localization.get(tag, tag),
                "history": snapshot(parse(read(p)), snapshot_date),
            }
    with Image.open(asset("map/provinces.bmp")) as source:
        image = source.convert("RGB")
    width, height = image.size
    encoded = bytearray(width * height * 3)
    pixels = image.load()
    neighbors = defaultdict(set)
    sums = defaultdict(lambda: [0, 0, 0])
    unknown = 0
    previous = [0] * width
    for y in range(height):
        current = []
        for x in range(width):
            pid = colors.get(pixels[x, y], 0)
            current.append(pid)
            offset = (y * width + x) * 3
            encoded[offset] = pid >> 16
            encoded[offset + 1] = (pid >> 8) & 255
            encoded[offset + 2] = pid & 255
            if not pid:
                unknown += 1
                continue
            s = sums[pid]
            s[0] += x
            s[1] += y
            s[2] += 1
            for other in (current[x - 1] if x else 0, previous[x]):
                if other and other != pid:
                    neighbors[pid].add(other)
                    neighbors[other].add(pid)
        previous = current
    image.close()
    raster = Image.frombytes("RGB", (width, height), bytes(encoded))
    del encoded
    for pid, province in provinces.items():
        x, y, n = sums[pid]
        province.update(
            neighbors=sorted(neighbors[pid]),
            centroid=[x / n, y / n] if n else None,
            pixels=n,
        )
    adjacency = asset("map/adjacencies.csv", False)
    special = list(rows(adjacency)) if adjacency else []
    terrain = asset("map/terrain.txt", False)
    terrain_rules = parse(read(terrain)) if terrain else None
    default = asset("map/default.map", False)
    data = dict(
        schema=1,
        date=when.isoformat(),
        width=width,
        height=height,
        unknownPixels=unknown,
        provinces=list(provinces.values()),
        countries=countries,
        specialAdjacencyRows=special,
        terrainRules=terrain_rules,
        mapRules=parse(read(default)) if default else None,
    )
    if include_oob:
        data["initialUnits"], skipped = import_oob(
            files("history/units", "*.txt"), countries, provinces, when
        )
        data["oobImport"] = {
            "skipped": skipped,
            "unsupportedFields": [
                "leaders",
                "historical_model",
                "experience",
                "reserve",
                "transport/cargo",
                "individual brigade stats",
            ],
        }
    out.mkdir(parents=True, exist_ok=True)
    raster.save(out / "province-ids.png")
    (out / "map.json").write_text(
        json.dumps(data, ensure_ascii=False), encoding="utf-8"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", type=Path)
    parser.add_argument("--tfh", type=Path)
    parser.add_argument(
        "--date", default="1936-01-01", help="snapshot date (YYYY-MM-DD)"
    )
    parser.add_argument(
        "--oob", action="store_true", help="import matching local historical formations"
    )
    args = parser.parse_args()
    try:
        parse_date(args.date)
    except ValueError as exc:
        parser.error(str(exc))
    out = Path(__file__).resolve().parents[1] / "public/local"
    for root in [args.base, args.tfh]:
        if root and (
            out.resolve().is_relative_to(root.resolve())
            or root.resolve().is_relative_to(out.resolve())
        ):
            parser.error("source and output must not overlap")
    run(args.base, args.tfh, out, args.date, args.oob)


if __name__ == "__main__":
    main()
