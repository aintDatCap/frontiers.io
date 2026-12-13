"""Recreate editable geometry in the running Blender MCP instance.

Run from repository root with uvx --from mcp-for-blender python
art/infantry-prototype/build_via_mcp.py. Then use export.py -- assemble.
"""

import asyncio
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT = Path(__file__).resolve().parents[2]
ART = Path(__file__).resolve().parent
QA = ROOT / "test-results/blender-infantry"


async def main():
    QA.mkdir(parents=True, exist_ok=True)
    code = "\n".join(
        (ART / p).read_text()
        for p in ("surface.py", "jacket.py", "face.py", "polish.py", "sculpt.py")
    )
    for stage, name in (
        ("blockout", "blockout"),
        ("lod1", "lod1"),
        ("detailed", "detail"),
    ):
        code += f"\nscene, collection = create({stage!r})\n"
        code += f"bpy.data.libraries.write({str(QA / (name + '.blend'))!r}, {{scene}}, fake_user=True)\n"
        code += f"print({stage!r}, len(collection.objects), 'parts')\n"
    params = StdioServerParameters(command="uvx", args=["mcp-for-blender"])
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            result = await session.call_tool("execute_blender_code", {"code": code})
            messages = [c.text for c in result.content if c.type == "text"]
            print("\n".join(messages))
            if result.isError or not any(
                "Code executed successfully" in m for m in messages
            ):
                raise RuntimeError("Blender MCP execution failed")


if __name__ == "__main__":
    asyncio.run(main())
