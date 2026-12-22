# /// script
# requires-python = ">=3.10"
# dependencies = ["openai-agents", "tzdata"]
# ///
"""A small OpenAI Agents SDK agent that runs on a non-OpenAI endpoint (OpenRouter).

Run:  uv run agent.py "What is 17% of 2340, and what time is it in Tokyo?"
  or: pip install openai-agents tzdata && python agent.py "..."

Reads OPENROUTER_API_KEY and OPENROUTER_MODEL from the environment, falling back
to the project's .env file two folders up.
"""

import asyncio
import os
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from agents import (
    Agent,
    AsyncOpenAI,
    OpenAIChatCompletionsModel,
    Runner,
    function_tool,
    set_tracing_disabled,
)


def load_env_file() -> None:
    env_file = Path(__file__).resolve().parents[2] / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        key, sep, value = line.partition("=")
        if sep and not line.lstrip().startswith("#"):
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


@function_tool
def calculate(expression: str) -> str:
    """Evaluate a basic arithmetic expression, for example '0.17 * 2340'."""
    if not set(expression) <= set("0123456789+-*/(). "):
        return "Only numbers, spaces and + - * / ( ) . are allowed."
    try:
        return str(eval(expression, {"__builtins__": {}}))
    except Exception as error:
        return f"Could not evaluate: {error}"


@function_tool
def current_time(timezone: str) -> str:
    """Return the current date and time in an IANA timezone, for example 'Asia/Tokyo'."""
    try:
        return datetime.now(ZoneInfo(timezone)).strftime("%Y-%m-%d %H:%M %Z")
    except Exception:
        return f"Unknown timezone: {timezone}"


async def main(question: str) -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Windows consoles default to a legacy code page
    load_env_file()
    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        sys.exit("Set OPENROUTER_API_KEY (or put it in the project's .env).")
    model_name = os.environ.get("OPENROUTER_MODEL", "openai/gpt-oss-120b")

    # Tracing defaults to exporting to OpenAI, which needs an OpenAI key.
    set_tracing_disabled(True)

    # OpenRouter speaks the Chat Completions protocol, not OpenAI's Responses API,
    # so wrap a custom client in OpenAIChatCompletionsModel.
    client = AsyncOpenAI(base_url="https://openrouter.ai/api/v1", api_key=api_key)
    model = OpenAIChatCompletionsModel(model=model_name, openai_client=client)

    agent = Agent(
        name="Helper",
        instructions="Answer briefly. Use the tools for arithmetic and for the current time.",
        model=model,
        tools=[calculate, current_time],
    )

    result = await Runner.run(agent, question)
    print(f"[{model_name}]")
    print(result.final_output)


if __name__ == "__main__":
    asyncio.run(main(" ".join(sys.argv[1:]) or "What is 17% of 2340, and what time is it in Tokyo?"))
