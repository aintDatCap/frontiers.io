"""Editable regional look development through Blender MCP, using the canonical DEM and raster."""
import json
import struct
import sys
import zlib
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from rules import ROOT, REGIONS, STYLES, load_inputs, paint, relief_function

QA = ROOT / "test-results/strategic-atlas/prototypes"


def png(path, width, height, rows):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"".join(b"\0" + bytes(row) for row in rows), 9)) + chunk(b"IEND", b""))


def build():
    QA.mkdir(parents=True, exist_ok=True)
    at, meters = load_inputs()
    scenes = []
    for region, (west, south, east, north) in REGIONS.items():
        # Smooth land paint; sea coverage comes from the independently prepared categorical mask.
        tw, th = (east-west)*8, (north-south)*8
        physical = []
        for y in range(th):
            row = []
            for x in range(tw):
                lon, lat = west+(x+.5)/8, north-(y+.5)/8
                row.extend(paint(lon,lat,at,meters))
            physical.append(row)
        texture = QA / f"{region}-physical.png"
        png(texture,tw,th,physical)
        for style,(resolution,radius,crest,maximum,power) in STYLES.items():
            name=f"{region}-{style}"
            scene=bpy.data.scenes.new(f"Atlas {name}")
            scenes.append(scene)
            cols,rows=(east-west)*resolution,(north-south)*resolution
            step=4/resolution
            vertices,faces,heights=[],[],[]
            relief = relief_function(style,at,meters)
            for y in range(rows+1):
                lat=north-y/resolution
                for x in range(cols+1):
                    lon=west+x/resolution
                    height=relief(lon,lat)
                    vertices.append((x*step,-y*step,height))
                    heights.append(height)
            for y in range(rows):
                for x in range(cols):
                    a=y*(cols+1)+x
                    b,c=a+1,a+cols+1
                    faces.extend([(a,c,b),(b,c,c+1)])
            mesh=bpy.data.meshes.new(name)
            mesh.from_pydata(vertices,[],faces)
            mesh.update()
            uv=mesh.uv_layers.new(name="Atlas UV")
            for poly in mesh.polygons:
                poly.use_smooth=True
                for loop in poly.loop_indices:
                    x,y,_=vertices[mesh.loops[loop].vertex_index]
                    uv.data[loop].uv=(x/(cols*step),1+y/(rows*step))
            mat=bpy.data.materials.new(name+" matte paint")
            mat.use_nodes=True
            shader=mat.node_tree.nodes.get("Principled BSDF")
            shader.inputs["Roughness"].default_value=1
            shader.inputs["Specular IOR Level"].default_value=0
            tex=mat.node_tree.nodes.new("ShaderNodeTexImage")
            tex.image=bpy.data.images.load(str(texture),check_existing=False)
            tex.image.pack()
            tex.interpolation="Linear"
            mat.node_tree.links.new(tex.outputs["Color"],shader.inputs["Base Color"])
            mesh.materials.append(mat)
            obj=bpy.data.objects.new(name,mesh)
            scene.collection.objects.link(obj)
            (QA/f"{name}-surface.json").write_text(json.dumps({"cols":cols,"rows":rows,"step":step,"heights":heights},separators=(",",":")))
    bpy.data.libraries.write(str(QA/"atlas-prototypes.blend"),set(scenes),fake_user=True)
    print("Strategic Atlas scenes:",[s.name for s in scenes])


if __name__=="__main__":
    build()
