"""Downloads Kokoro multi-lingual v1.0 (Chinese + English) for the offline voice, once.

    uv run --no-sync python scripts/download_kokoro.py [target_dir]

The default target is ~/.tujie/models/kokoro, which config.yaml's `kokoro_dir` reads. The model
comes from the sherpa-onnx releases on GitHub: the full-precision build (334 MB to download),
or the int8 build (126 MB) if that fails. On laptop CPUs the full build was ~4x faster (int8
ran at half real time, too slow to speak without pauses).
"""

from __future__ import annotations

import shutil
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models"
ARCHIVES = ("kokoro-multi-lang-v1_0", "kokoro-int8-multi-lang-v1_0")


def download(url: str, out: Path) -> None:
    print(url)
    with urllib.request.urlopen(url, timeout=60) as response, out.open("wb") as file:
        total = int(response.headers.get("Content-Length") or 0)
        done = 0
        while chunk := response.read(1 << 20):
            file.write(chunk)
            done += len(chunk)
            if total:
                print(f"\r  {done * 100 // total}% of {total >> 20} MB", end="", flush=True)
    print()


def unpack(archive: Path, name: str, target: Path) -> None:
    with tarfile.open(archive, "r:bz2") as tar:
        root = Path(tempfile.mkdtemp(dir=target.parent))
        try:
            tar.extractall(root, filter="data")  # refuses paths that leave the folder
            source = root / name
            for item in source.iterdir():
                dest = target / item.name
                if dest.exists():
                    shutil.rmtree(dest) if dest.is_dir() else dest.unlink()
                shutil.move(str(item), dest)
        finally:
            shutil.rmtree(root, ignore_errors=True)


def main() -> None:
    target = Path(sys.argv[1] if len(sys.argv) > 1 else "~/.tujie/models/kokoro").expanduser()
    target.mkdir(parents=True, exist_ok=True)
    if any((target / n).is_file() for n in ("model.int8.onnx", "model.onnx")):
        print(f"Kokoro is already here: {target}")
        return
    last: Exception | None = None
    for name in ARCHIVES:
        archive = target.parent / f"{name}.tar.bz2.part"
        try:
            download(f"{RELEASE}/{name}.tar.bz2", archive)
            print("unpacking…")
            unpack(archive, name, target)
            print(f"Kokoro is ready in {target}")
            return
        except Exception as error:
            last = error
            print(f"  failed: {error}")
        finally:
            archive.unlink(missing_ok=True)
    raise SystemExit(f"could not download Kokoro: {last}")


if __name__ == "__main__":
    main()
