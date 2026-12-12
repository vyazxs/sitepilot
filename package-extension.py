#!/usr/bin/env python3

import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
OUTPUT = DIST / "sitepilot.zip"

RUNTIME_FILES = (
    "manifest.json",
    "background.js",
    "dashboard.html",
    "dashboard.css",
    "dashboard.js",
    "popup.html",
    "popup.css",
    "popup.js",
    "quick-actions.js",
    "reminders.js",
    "settings.js",
    "statistics.js",
    "storage.js",
    "website-detection.js",
)


def main() -> None:
    DIST.mkdir(parents=True, exist_ok=True)
    if OUTPUT.exists():
        OUTPUT.unlink()

    staging = DIST / "sitepilot"
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir()

    for relative_path in RUNTIME_FILES:
        source = ROOT / relative_path
        if not source.is_file():
            raise FileNotFoundError(f"Missing extension file: {relative_path}")
        shutil.copy2(source, staging / relative_path)

    shutil.copytree(ROOT / "assets", staging / "assets")
    shutil.make_archive(str(OUTPUT.with_suffix("")), "zip", staging)
    shutil.rmtree(staging)
    print(OUTPUT)


if __name__ == "__main__":
    main()
