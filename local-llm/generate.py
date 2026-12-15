from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from mlx_lm import generate, load
from mlx_lm.sample_utils import make_sampler

ROOT = Path(__file__).resolve().parent
CATALOG = json.loads((ROOT / "model.json").read_text(encoding="utf-8"))
THINK = re.compile(r"<think>.*?</think>", re.DOTALL)


def selected_plugin(plugin_id: str) -> dict:
    for row in CATALOG["models"]:
        if row["id"] == plugin_id:
            return row
    raise SystemExit("未找到指定的本机模型，请检查模型标识")


def chat_prompt(tokenizer, messages: list[dict[str, str]]) -> str:
    kwargs = {"tokenize": False, "add_generation_prompt": True}
    try:
        return tokenizer.apply_chat_template(
            messages,
            enable_thinking=CATALOG["enableThinking"],
            **kwargs,
        )
    except TypeError:
        return tokenizer.apply_chat_template(messages, **kwargs)


def main() -> None:
    parser = argparse.ArgumentParser(description="用本机模型生成一段中文。")
    parser.add_argument("--plugin", required=True)
    parser.add_argument("--system", required=True)
    parser.add_argument("--max-tokens", type=int, default=CATALOG["maxTokens"])
    args = parser.parse_args()
    user = sys.stdin.read().strip()
    if not user:
        raise SystemExit("请把要写的内容从标准输入传入。")

    plugin = selected_plugin(args.plugin)
    model, tokenizer = load(str(ROOT / "weights" / plugin["localDir"]))
    messages = [
        {"role": "system", "content": args.system},
        {"role": "user", "content": user},
    ]
    sampler = make_sampler(
        temp=CATALOG["temperature"],
        top_p=CATALOG["topP"],
        top_k=CATALOG["topK"],
    )
    text = generate(
        model,
        tokenizer,
        prompt=chat_prompt(tokenizer, messages),
        max_tokens=args.max_tokens,
        sampler=sampler,
        verbose=False,
    )
    sys.stdout.write(THINK.sub("", text).strip() + "\n")


if __name__ == "__main__":
    main()
