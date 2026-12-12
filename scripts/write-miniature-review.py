"""Generate the review inventory and family contact sheets from captured exports."""
import json
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path("docs/unit-model-review/polishing")
NOTES = {
    "infantry": ("Rigid bodies, disconnected limbs, uniform pose", "Continuous boots/limbs, helmet and kit, two differentiated poses", "Stylized face; small details disappear at map scale"),
    "militia": ("Generic helmet and mannequin stance", "Field cap, asymmetric colors and kit, organic limbs", "Differences subtle at map scale"),
    "garrison": ("Generic infantry silhouette and floating kit", "Upright guard, vertical prop and attached gear", "Facial simplification"),
    "mountain": ("Generic infantry with simple backpack", "Cap, large mountain pack, rolled kit and joined limbs", "Small kit not readable at map scale"),
    "paratrooper": ("Indistinct generic figure", "Distinct harness and large pack, continuous figure", "Fine straps not individually readable"),
    "marine": ("Rigid generic figure", "Differentiated sleeves/kit, helmet and joined limbs", "Similar outline to infantry"),
    "engineer": ("Floating rectangular tool/kit", "Attached shovel and utility pouch, organic figure", "Small tools symbolic"),
    "cavalry": ("Blocky horse and disconnected rider/legs", "Tapered neck, muzzle, ears, articulated limbs, seated rider and saddle/reins", "Stylized head and neck junction"),
    "motorized": ("Faceted cab, block wheels and tarp", "Rounded hood, tire rims, arches, coherent cab/tarp and joined bumpers", "Simplified undercarriage"),
    "mechanized": ("Solid track blocks and generic transport body", "Open halftrack, continuous track rings, road wheels with corrected spacing", "Running gear simplified"),
    "hq": ("Generic truck, isolated antenna and rear plaque", "Radio van, seated roof antenna, windows, joined bumper and plaque", "Box body deliberately simple"),
    "light_armor": ("Solid tracks, generic hull and turret", "Narrow compact hull, annular track belt, wheels and fenders", "Simplified small road wheels"),
    "medium_armor": ("Similar variants, solid tracks and generic turret", "Distinct hull/turret profiles, hollow track belts, spaced road wheels", "National variants are stylized, not exact replicas"),
    "heavy_armor": ("Generic enlarged tank with solid tracks", "Heavy hull, broad turret, continuous belts and side wheels", "Running gear simplified"),
    "tank_destroyer": ("Generic tank silhouette, solid tracks", "Low fixed casemate, distinct chassis and continuous belts", "Small hardware omitted"),
    "artillery": ("Disconnected-looking carriage, unsupported crate", "Coherent wheel carriage, trail feet and supported kit", "Stylized hardware"),
    "anti_air": ("Elevated mount visibly separated from chassis", "Continuous pedestal, braces and trail feet; crate tray at LOD2", "Small details symbolic"),
    "anti_tank": ("Shield and carriage weakly joined", "Seated shield, coherent wheels, trails and support tray", "Simplified support geometry"),
    "rocket_artillery": ("Blocky raised rack, weak support", "Connected rack and chassis, wheels, trails and supported kit", "Simplified launcher silhouette"),
    "fighter": ("Oversized canopy, rigid prop and dark wing ends", "Embedded glazing, shaped blades, reshaped wing and tail", "Side-view end caps dark; map contrast modest"),
    "cas": ("Generic wing, props and oversized canopy", "Gull wing, shaped blades and lowered seated wheel spats", "Side-view caps dark; map distinction modest"),
    "tactical_bomber": ("Generic twin nacelles and glazing", "Connected nacelles, shaped blades and dorsal glazing", "Similar to transport at map scale"),
    "strategic_bomber": ("Thin generic fuselage and four generic nacelles", "Four attached nacelles, broad wings and glazing", "Small propellers weak at map scale"),
    "naval_bomber": ("Generic twin-engine outline", "Twin tail, attached nacelles and ventral fairing", "Fine fins disappear at map scale"),
    "transport_plane": ("Generic bomber-like body and irregular windows", "Broader fuselage and conformal side glazing at LOD2", "Some windows occluded by wing from side"),
    "destroyer": ("Disconnected-looking mount and generic hull", "Continuous shaped hull, single funnel, attached bridge and mounts", "Gray deck low contrast"),
    "light_cruiser": ("Generic hull and tiered assembly", "Shaped hull, connected bridge, two funnels and seated mounts", "Similar to heavy cruiser at map size"),
    "heavy_cruiser": ("Generic hull, raised turret supports weak", "Broader hull, seated mounts with pedestals, bridge and boats", "Fine stanchions and muted map contrast"),
    "battleship": ("Generic hull, crowded superstructure", "Broader hull, connected tiered bridge and triple mounts, deck contrast", "Aft details crowded"),
    "carrier": ("Generic deck, island and hull joint", "Offset island, dashed runway, supported hangar and parked aircraft", "Abrupt overhang ends and very simple deck aircraft"),
    "submarine": ("Simplistic hull and detached-looking stern/roof", "Shaped hull, sail, periscope, deck and joined stern planes", "Boxy conning tower"),
    "transport_ship": ("Generic deck and loose-looking spars", "Cream bridge, cargo hatches and attached derricks", "Fine derricks disappear at map scale"),
}

def load(p):
    return json.loads(p.read_text())

def main():
    entries = load(Path("public/models/units/manifest.json"))["entries"]
    lines = ["# Military miniature review matrix", "",
        "All 70 exported GLBs have five individually captured 1024×1024 views before and after, plus intermediate stages. Each GLB was visually compared in its own ten-view panel (384px close-up tiles; map view at native scale). A subset of original close-ups was opened at full resolution; this is not exhaustive full-resolution, underside, wireframe, or per-animation visual certification.",
        "",
        "Iteration count = recorded post-baseline capture stages (including after), not a claim of separate edits for each asset. The final vehicle re-capture followed shared road-wheel, bumper and crate support adjustments. Export validation is not a watertightness or physical-accuracy guarantee.",
        "",
        "| GLB | Variant | LOD | Initial defect | Correction | Capture iterations | Triangles before → after | Views | Visual status | Technical | Residual limitation |",
        "| --- | --- | ---: | --- | --- | ---: | ---: | --- | --- | --- | --- |"]
    groups = {}
    for e in entries:
        d = ROOT / e["id"] / e["preset"] / f'lod{e["lod"]}'
        before, after = load(d / "before/entry.json"), load(d / "after/entry.json")
        assert after == e, (d, "capture metadata differs from manifest")
        for stage in ("before", "after"):
            for view in ("front", "rear", "side", "top", "map"):
                with Image.open(d / stage / (view + ".png")) as im:
                    assert im.size == (1024, 1024), (d, stage, view)
        issue, fix, limit = NOTES[e["id"]]
        if e["id"] == "medium_armor":
            fix += "; " + {"generic":"neutral medium silhouette","german":"faceted angular turret and hull","soviet":"sloped hull and cast turret","american":"rounded cast hull/turret"}[e["preset"]]
        rel = d.relative_to(ROOT).as_posix()
        n = len(list(d.glob("iteration-*"))) + 1
        status = "Compared 5 views per stage; final recaptured"
        lines.append(f'| {e["key"]} | {e["preset"]} | {e["lod"]} | {issue} | {fix} | {n} | {before["triangles"]} → {after["triangles"]} | [before]({rel}/before/) / [after]({rel}/after/) / [panel]({rel}/comparison.png) | {status} | GLB validated; capture metadata matches | {limit} |')
        group = e["category"]
        if group == "land":
            group = "figures" if e["id"] in {"infantry","militia","garrison","mountain","paratrooper","marine","engineer","cavalry"} else "ground-vehicles"
        groups.setdefault(group, []).append((e, d))
    assert len(entries) == 70
    (ROOT / "REVIEW_MATRIX.md").write_text("\n".join(lines) + "\n")
    output = ROOT / "contact-sheets"
    output.mkdir(exist_ok=True)
    for name, items in groups.items():
        cols, tile, height = 4, 256, 150
        rows = (len(items) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * tile * 2, rows * height + 32), "#17232a")
        draw = ImageDraw.Draw(sheet)
        draw.text((8, 8), name + " / BEFORE (left) and AFTER (right)", fill="white")
        for i, (e, d) in enumerate(items):
            x, y = (i % cols) * tile * 2, (i // cols) * height + 32
            draw.text((x + 5, y + 3), e["key"], fill="white")
            for j, stage in enumerate(("before", "after")):
                with Image.open(d / stage / "front.png") as im:
                    sheet.paste(im.resize((128,128),Image.Resampling.LANCZOS), (x + j*tile + 64, y+20))
        sheet.save(output / (name + ".png"), optimize=True)
    print(f"{len(entries)} validated capture records; {len(groups)} family sheets")

if __name__ == "__main__":
    main()
