#!/usr/bin/env python3
import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

from PIL import Image, ImageOps

TARGET_LONG_EDGES = (600, 1600, 2400)
SUPPORTED_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp"}
COLLECTION_NAME_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
COLLECTION_LAYOUTS = ("standard", "wide", "portrait", "dark", "grid")
COLLECTION_ORIENTATIONS = ("landscape", "portrait")
COLLECTION_COLUMN_COUNTS = (1, 2, 3, 4)
COLLECTION_THEMES = ("abstract", "travel")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate metadata-free WebP and JPEG derivatives and a collection YAML file."
    )
    parser.add_argument("input_folder", type=Path, help="Folder containing source images.")
    parser.add_argument("collection", help="Collection slug used for the output folder.")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("public/images"),
        help="Root output directory (default: public/images).",
    )
    parser.add_argument(
        "--yaml-dir",
        type=Path,
        default=Path("content/collections"),
        help="Directory for the generated collection YAML (default: content/collections).",
    )
    parser.add_argument("--title", help="Collection title (default: derived from the collection slug).")
    parser.add_argument("--year", type=int, help="Collection year (default: current year).")
    parser.add_argument(
        "--theme",
        choices=COLLECTION_THEMES,
        help="Theme for the generated collection YAML (required unless --no-yaml).",
    )
    parser.add_argument(
        "--layout",
        choices=COLLECTION_LAYOUTS,
        default="standard",
        help="Collection layout preset (default: standard).",
    )
    parser.add_argument(
        "--columns",
        type=int,
        choices=COLLECTION_COLUMN_COUNTS,
        help="Desktop column count for the grid layout (default: 3 when layout is grid).",
    )
    parser.add_argument(
        "--orientation",
        choices=COLLECTION_ORIENTATIONS,
        help="Cover orientation (default: derived from the cover image).",
    )
    parser.add_argument("--description", help="Optional collection description for the generated YAML.")
    parser.add_argument("--cover", help="Source filename to use as the cover (default: first image).")
    parser.add_argument("--no-yaml", action="store_true", help="Do not generate a collection YAML file.")
    parser.add_argument(
        "--overwrite-yaml",
        action="store_true",
        help="Overwrite an existing collection YAML file (discards manual edits).",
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


def yaml_quote(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def default_title(collection: str) -> str:
    return " ".join(part.capitalize() for part in collection.split("-"))


def build_collection_yaml(
    collection: str,
    title: str,
    year: int,
    theme: str,
    orientation: str,
    cover: str,
    layout: str,
    image_files: list[str],
    columns: int | None = None,
    description: str | None = None,
) -> str:
    lines = [
        "schemaVersion: 1",
        f"title: {yaml_quote(title)}",
        f"slug: {collection}",
        f"year: {year}",
        f"theme: {theme}",
        f"orientation: {orientation}",
    ]
    if description:
        lines.append(f"description: {yaml_quote(description)}")
    lines.extend(
        [
            f"cover: {yaml_quote(cover)}",
            f"layout: {layout}",
        ]
    )
    if columns is not None:
        lines.append(f"columns: {columns}")
    lines.append("images:")
    lines.extend(f"  - file: {yaml_quote(file)}" for file in image_files)
    return "\n".join(lines) + "\n"


def main() -> int:
    args = parse_args()
    input_folder = args.input_folder
    collection = args.collection

    if args.columns is not None and args.layout != "grid":
        print("--columns can only be used with --layout grid.", file=sys.stderr)
        return 1

    if not args.no_yaml and args.theme is None:
        print(
            "--theme is required when generating collection YAML (use --no-yaml to skip YAML).",
            file=sys.stderr,
        )
        return 1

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

    source_names = {source.name for source in sources}
    cover = args.cover or sources[0].name
    if cover not in source_names:
        print(f"Cover image not found in input folder: {cover}", file=sys.stderr)
        return 1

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
    (output_folder / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )

    print(f"Processed {len(sources)} image(s) into {output_folder}")
    print(f"Manifest: {output_folder / 'manifest.json'}")

    if args.no_yaml:
        return 0

    cover_entry = manifest_images[cover]
    orientation = args.orientation
    if orientation is None:
        orientation = "portrait" if cover_entry["height"] > cover_entry["width"] else "landscape"

    columns = args.columns if args.layout == "grid" else None
    if args.layout == "grid" and columns is None:
        columns = 3

    yaml_text = build_collection_yaml(
        collection=collection,
        title=args.title or default_title(collection),
        year=args.year if args.year is not None else date.today().year,
        theme=args.theme,
        orientation=orientation,
        cover=cover,
        layout=args.layout,
        image_files=[source.name for source in sources],
        columns=columns,
        description=args.description,
    )

    yaml_path = args.yaml_dir / f"{collection}.yaml"
    if yaml_path.exists() and not args.overwrite_yaml:
        print(f"Collection YAML already exists; leaving unchanged: {yaml_path}")
        print("Use --overwrite-yaml to regenerate it (this discards manual edits).")
        return 0

    yaml_path.parent.mkdir(parents=True, exist_ok=True)
    yaml_path.write_text(yaml_text, encoding="utf-8", newline="\n")
    print(f"Collection YAML: {yaml_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
