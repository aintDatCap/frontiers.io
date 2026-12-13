"""Author editable regional prototype meshes through the live Blender MCP addon."""
import asyncio
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    root = Path(__file__).resolve().parents[2]
    path = root / "art/strategic-atlas/prototype.py"
    code = f"import os, runpy\nos.chdir({str(root)!r})\nrunpy.run_path({str(path)!r}, run_name='__main__')"
    async with stdio_client(StdioServerParameters(command="uvx", args=["mcp-for-blender"])) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            result = await session.call_tool("execute_blender_code", {"code": code})
            messages = [c.text for c in result.content if c.type == "text"]
            print("\n".join(messages))
            if result.isError or not any("Code executed successfully" in m for m in messages):
                raise RuntimeError("Blender MCP execution failed")


if __name__ == "__main__":
    asyncio.run(main())
