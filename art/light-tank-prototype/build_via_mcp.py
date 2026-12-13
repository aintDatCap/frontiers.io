"""Build both editable Blender scenes through the running MCP addon."""

import asyncio
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ART = Path(__file__).resolve().parent
QA = ART.parents[1] / "test-results/blender-light-tank"


async def main():
    QA.mkdir(parents=True, exist_ok=True)
    code = (ART / "sculpt.py").read_text()
    code += "\nlow, high = create(1), create(2)\n"
    code += f"bpy.data.libraries.write({str(QA / 'master-library.blend')!r}, {{low, high}}, fake_user=True)\n"
    code += "print('Light tank scenes:', len(low.objects), len(high.objects))\n"
    async with stdio_client(
        StdioServerParameters(command="uvx", args=["mcp-for-blender"])
    ) as (read, write):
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
