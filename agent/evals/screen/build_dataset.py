"""Renders the screen eval dataset into evals/screen/dataset/ (same fonts, same bytes).

uv run --no-sync python evals/screen/build_dataset.py           # write the files
uv run --no-sync python evals/screen/build_dataset.py --check   # exit 1 if they would change
"""

from __future__ import annotations

import argparse
import sys

from screen_eval.build import build, differences, write
from screen_eval.dataset import DATASET_DIR
from screen_eval.render import fonts_available


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="only report files that would change")
    args = parser.parse_args()
    if not fonts_available():
        print("the Windows fonts this dataset uses are missing", file=sys.stderr)
        return 2
    files = build()
    changed = differences(files)
    if args.check:
        for name in changed:
            print(f"differs: {name}")
        print(f"{len(changed)} of {len(files)} files differ")
        return 1 if changed else 0
    write(files)
    items = (len(files) - 1) // 2
    print(f"wrote {items} items to {DATASET_DIR} ({len(changed)} files changed)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
