#!/usr/bin/env python3
import argparse
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageOps

TARGET_LONG_EDGES = (600, 1600, 2400)
SUPPORTED_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp"}
COLLECTION_NAME_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate metadata-free WebP and JPEG derivatives for a collection."
    )
    parser.add_argument("input_folder", type=Path, help="Folder containing source images.")
    parser.add_argument("collection", help="Collection slug used for the output folder.")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("public/images"),
        help="Root output directory (default: public/images).",
    )
    return parser.parse_args()


def to_rgb(image: Image.Image) -> Image.Image:
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.split()[-1])
        return background
    return image.convert("RGB")


def variant_size(width: int, height: int, long_edge: int) -> tuple[int, int]:
    scale = min(1.0, long_edge / max(width, height))
    return max(1, round(width * scale)), max(1, round(height * scale))


def process_source(source: Path, output_folder: Path) -> dict:
    with Image.open(source) as opened:
        oriented = ImageOps.exif_transpose(opened)
        rgb = to_rgb(oriented)
        rgb.info.clear()

    variants = []
    for target in TARGET_LONG_EDGES:
        width, height = variant_size(rgb.width, rgb.height, target)
        resized = rgb if (width, height) == rgb.size else rgb.resize((width, height), Image.Resampling.LANCZOS)
        resized.info.clear()

        webp_name = f"{source.stem}-{target}.webp"
        jpg_name = f"{source.stem}-{target}.jpg"

        resized.save(output_folder / webp_name, format="WEBP", quality=82, method=6)
        resized.save(
            output_folder / jpg_name,
            format="JPEG",
            quality=82,
            optimize=True,
            progressive=True,
        )

        variants.append(
            {
                "width": width,
                "height": height,
                "webp": webp_name,
                "jpg": jpg_name,
            }
        )

    largest = variants[-1]
    return {
        "width": largest["width"],
        "height": largest["height"],
        "variants": variants,
    }


def main() -> int:
    args = parse_args()
    input_folder = args.input_folder
    collection = args.collection

    if not COLLECTION_NAME_PATTERN.fullmatch(collection):
        print(
            "Collection name must use lowercase letters, numbers, and hyphens.",
            file=sys.stderr,
        )
        return 1

    if not input_folder.is_dir():
        print(f"Input folder not found: {input_folder}", file=sys.stderr)
        return 1

    sources = sorted(
        path
        for path in input_folder.iterdir()
        if path.is_file() and not path.name.startswith(".") and path.suffix.lower() in SUPPORTED_SUFFIXES
    )
    if not sources:
        print(f"No supported images found in {input_folder}", file=sys.stderr)
        return 1

    stems = set()
    for source in sources:
        if source.stem in stems:
            print(f"Duplicate image stem in input folder: {source.stem}", file=sys.stderr)
            return 1
        stems.add(source.stem)

    output_folder = args.output_dir / collection
    output_folder.mkdir(parents=True, exist_ok=True)

    manifest_images = {}
    for source in sources:
        manifest_images[source.name] = process_source(source, output_folder)

    manifest = {
        "schemaVersion": 1,
        "collection": collection,
        "images": manifest_images,
    }
    (output_folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    print(f"Processed {len(sources)} image(s) into {output_folder}")
    print(f"Manifest: {output_folder / 'manifest.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
