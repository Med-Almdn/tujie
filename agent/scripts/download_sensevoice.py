"""Downloads SenseVoice-Small (int8, ~230 MB) for offline speech in, once.

    uv run --no-sync python scripts/download_sensevoice.py [target_dir]

The default target is ~/.tujie/models/sense-voice, which config.yaml's `sensevoice_dir` reads.
Tries Hugging Face, then its mirror (hf-mirror.com) when Hugging Face is out of reach.
"""

from __future__ import annotations

import sys
import urllib.request
from pathlib import Path

REPO = "csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17"
FILES = ("model.int8.onnx", "tokens.txt")
HOSTS = ("https://huggingface.co", "https://hf-mirror.com")


def fetch(name: str, target: Path) -> None:
    out = target / name
    if out.exists() and out.stat().st_size > 0:
        print(f"{name}: already here")
        return
    last: Exception | None = None
    for host in HOSTS:
        url = f"{host}/{REPO}/resolve/main/{name}"
        part = out.with_suffix(out.suffix + ".part")
        try:
            print(f"{name}: {url}")
            with urllib.request.urlopen(url, timeout=60) as response, part.open("wb") as file:
                total = int(response.headers.get("Content-Length") or 0)
                done = 0
                while chunk := response.read(1 << 20):
                    file.write(chunk)
                    done += len(chunk)
                    if total:
                        print(f"\r  {done * 100 // total}% of {total >> 20} MB", end="", flush=True)
            print()
            part.replace(out)
            return
        except Exception as error:
            last = error
            part.unlink(missing_ok=True)
            print(f"  failed: {error}")
    raise SystemExit(f"could not download {name}: {last}")


def main() -> None:
    target = Path(sys.argv[1] if len(sys.argv) > 1 else "~/.tujie/models/sense-voice").expanduser()
    target.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        fetch(name, target)
    print(f"SenseVoice is ready in {target}")


if __name__ == "__main__":
    main()
