#!/usr/bin/env python3
import argparse
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

import yaml
from PIL import Image, ImageOps

TARGET_LONG_EDGES = (600, 1600, 2400)
SUPPORTED_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp"}
COLLECTION_NAME_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
COLLECTION_LAYOUTS = ("standard", "wide", "portrait", "dark", "grid")
COLLECTION_ORIENTATIONS = ("landscape", "portrait")
COLLECTION_COLUMN_COUNTS = (1, 2, 3, 4)
RESERVED_THEME_SLUGS = {"collections", "images"}
DEFAULT_SITE_CONFIG = Path("site.config.yaml")
DEFAULT_STAGING_DIR = Path("publishing/processed")
DEFAULT_MANIFEST_DIR = Path("content/manifests")
DEFAULT_RCLONE_REMOTE = "r2"
DEFAULT_R2_BUCKET = "photography-images"
DEFAULT_R2_KEY_PREFIX = "photography/images"
CACHE_CONTROL = "public, max-age=31536000, immutable"
FINGERPRINT_LENGTH = 12
MANAGED_DERIVATIVE_PATTERN = re.compile(
    rf"^.+-[0-9a-f]{{{FINGERPRINT_LENGTH}}}-(?:600|1600|2400)\.(?:webp|jpg)$"
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate metadata-free WebP and JPEG derivatives, manifests, and optional R2 uploads."
    )
    parser.add_argument("input_folder", nargs="?", type=Path, help="Folder containing source images.")
    parser.add_argument("collection", nargs="?", help="Collection slug used for the staging folder and manifest.")
    parser.add_argument(
        "--staging-dir",
        "--output-dir",
        dest="staging_dir",
        type=Path,
        default=DEFAULT_STAGING_DIR,
        help="Root staging directory for derivatives (default: publishing/processed).",
    )
    parser.add_argument(
        "--manifest-dir",
        type=Path,
        default=DEFAULT_MANIFEST_DIR,
        help="Directory for committed manifests (default: content/manifests).",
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
        metavar="THEME",
        help="Theme defined under themes in site.config.yaml (required unless --no-yaml).",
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
    parser.add_argument(
        "--publish",
        action="store_true",
        help=(
            "Upload staged derivatives with rclone, verify them, remove stale objects under "
            "the collection prefix, verify again, and only then write the manifest."
        ),
    )
    parser.add_argument(
        "--publish-staged",
        nargs="?",
        const="*",
        metavar="SLUG",
        help=(
            "Upload and verify already-staged derivatives for SLUG, or all staged "
            "collections if omitted, using existing manifests. Removes stale objects "
            "under each collection prefix. Uses default rclone, bucket, key-prefix, "
            "and immutable cache settings."
        ),
    )
    parser.add_argument(
        "--audit",
        action="store_true",
        help="Compare remote R2 objects under --r2-key-prefix with all manifests; no files are modified.",
    )
    parser.add_argument(
        "--rclone-remote",
        default=DEFAULT_RCLONE_REMOTE,
        help="Local rclone remote configured for the R2 bucket (default: r2).",
    )
    parser.add_argument(
        "--r2-bucket",
        default=DEFAULT_R2_BUCKET,
        help="R2 bucket name (default: photography-images).",
    )
    parser.add_argument(
        "--r2-key-prefix",
        default=DEFAULT_R2_KEY_PREFIX,
        help="Shared R2 object key prefix (default: photography/images).",
    )
    return parser.parse_args()


def load_configured_themes(config_path: Path = DEFAULT_SITE_CONFIG) -> tuple[str, ...]:
    if not config_path.is_file():
        raise ValueError(f"Site config not found: {config_path}")

    try:
        config = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as error:
        raise ValueError(f"Invalid site config {config_path}: {error}") from error

    if not isinstance(config, dict):
        raise ValueError(f"Site config {config_path} must be a YAML mapping.")

    themes = config.get("themes")
    if not isinstance(themes, list) or not themes:
        raise ValueError(f"Site config {config_path} must define a non-empty themes list.")

    configured: list[str] = []
    seen: set[str] = set()
    for index, theme in enumerate(themes):
        if not isinstance(theme, str):
            raise ValueError(
                f"Site config {config_path}: themes[{index}] must use lowercase letters, numbers, and hyphens."
            )
        theme = theme.strip()
        if not COLLECTION_NAME_PATTERN.fullmatch(theme):
            raise ValueError(
                f"Site config {config_path}: themes[{index}] must use lowercase letters, numbers, and hyphens."
            )
        if theme in RESERVED_THEME_SLUGS:
            raise ValueError(f"Site config {config_path}: theme '{theme}' is reserved.")
        if theme in seen:
            raise ValueError(f"Site config {config_path}: duplicate theme '{theme}'.")
        seen.add(theme)
        configured.append(theme)

    return tuple(configured)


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


def variant_fingerprint(width: int, height: int, webp_bytes: bytes, jpg_bytes: bytes) -> str:
    digest = hashlib.sha256()
    digest.update(f"{width}x{height}\n".encode("ascii"))
    digest.update(len(webp_bytes).to_bytes(8, "big"))
    digest.update(webp_bytes)
    digest.update(len(jpg_bytes).to_bytes(8, "big"))
    digest.update(jpg_bytes)
    return digest.hexdigest()[:FINGERPRINT_LENGTH]


def variant_filenames(source_stem: str, fingerprint: str, target: int) -> tuple[str, str]:
    base = f"{source_stem}-{fingerprint}-{target}"
    return f"{base}.webp", f"{base}.jpg"


def encode_derivatives(image: Image.Image) -> tuple[bytes, bytes]:
    webp_buffer = io.BytesIO()
    image.save(webp_buffer, format="WEBP", quality=82, method=6)

    jpg_buffer = io.BytesIO()
    image.save(jpg_buffer, format="JPEG", quality=82, optimize=True, progressive=True)

    return webp_buffer.getvalue(), jpg_buffer.getvalue()


def process_source(source: Path, staging_folder: Path, collection: str) -> tuple[dict, set[str]]:
    with Image.open(source) as opened:
        oriented = ImageOps.exif_transpose(opened)
        rgb = to_rgb(oriented)
        rgb.info.clear()

    variants = []
    generated_names: set[str] = set()

    for target in TARGET_LONG_EDGES:
        width, height = variant_size(rgb.width, rgb.height, target)
        resized = rgb if (width, height) == rgb.size else rgb.resize((width, height), Image.Resampling.LANCZOS)
        resized.info.clear()

        webp_bytes, jpg_bytes = encode_derivatives(resized)
        fingerprint = variant_fingerprint(width, height, webp_bytes, jpg_bytes)
        webp_name, jpg_name = variant_filenames(source.stem, fingerprint, target)

        (staging_folder / webp_name).write_bytes(webp_bytes)
        (staging_folder / jpg_name).write_bytes(jpg_bytes)
        generated_names.update((webp_name, jpg_name))

        variants.append(
            {
                "width": width,
                "height": height,
                "webp": f"{collection}/{webp_name}",
                "jpg": f"{collection}/{jpg_name}",
            }
        )

    largest = variants[-1]
    return {
        "width": largest["width"],
        "height": largest["height"],
        "variants": variants,
    }, generated_names


def remove_stale_staged_files(staging_folder: Path, current_names: set[str]) -> None:
    for path in staging_folder.iterdir():
        if (
            path.is_file()
            and MANAGED_DERIVATIVE_PATTERN.fullmatch(path.name)
            and path.name not in current_names
        ):
            path.unlink()


def write_manifest(manifest_dir: Path, collection: str, manifest: dict) -> Path:
    manifest_dir.mkdir(parents=True, exist_ok=True)
    destination = manifest_dir / f"{collection}.json"
    temporary = manifest_dir / f".{collection}.json.tmp"
    temporary.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    temporary.replace(destination)
    return destination


def rclone_target(remote: str, bucket: str, key_prefix: str, collection: str | None = None) -> str:
    parts = [bucket]
    clean_prefix = key_prefix.strip("/")
    if clean_prefix:
        parts.append(clean_prefix)
    if collection:
        parts.append(collection)
    return f"{remote}:" + "/".join(parts)


def run_rclone(
    arguments: list[str],
    *,
    capture_stdout: bool = False,
    input_text: str | None = None,
) -> subprocess.CompletedProcess[str] | int:
    try:
        result = subprocess.run(
            arguments,
            text=True,
            input=input_text,
            capture_output=True,
            check=False,
        )
    except FileNotFoundError:
        print("rclone was not found on PATH; install and configure it before publishing or auditing.", file=sys.stderr)
        return 1

    if capture_stdout:
        if result.returncode != 0 and result.stderr.strip():
            print(result.stderr.strip(), file=sys.stderr)
        return result

    if result.stdout.strip():
        print(result.stdout.strip())
    if result.stderr.strip():
        print(result.stderr.strip(), file=sys.stderr)
    if result.returncode != 0:
        print(f"rclone command failed with exit code {result.returncode}.", file=sys.stderr)
    return result.returncode


def list_remote_files(remote_target: str) -> set[str] | None:
    result = run_rclone(
        ["rclone", "lsf", "--recursive", "--files-only", f"{remote_target}/"],
        capture_stdout=True,
    )
    if isinstance(result, int):
        return None
    if result.returncode != 0:
        print(f"Could not list remote images under {remote_target}/.", file=sys.stderr)
        return None
    return {
        line.strip().replace("\\", "/")
        for line in result.stdout.splitlines()
        if line.strip()
    }


def publish_derivatives(args: argparse.Namespace, collection: str, staging_folder: Path) -> int:
    local_files = {path.name for path in staging_folder.iterdir() if path.is_file()}
    if not local_files:
        print(f"No staged derivative files found in {staging_folder}.", file=sys.stderr)
        return 1

    remote_target = rclone_target(args.rclone_remote, args.r2_bucket, args.r2_key_prefix, collection)
    source = f"{staging_folder}/"
    destination = f"{remote_target}/"

    copy_command = [
        "rclone",
        "copy",
        source,
        destination,
        "--checksum",
        "--header-upload",
        f"Cache-Control: {CACHE_CONTROL}",
    ]
    print(f"Uploading staged derivatives to {destination}")
    copy_result = run_rclone(copy_command)
    if copy_result != 0:
        return int(copy_result)

    upload_check_command = ["rclone", "check", "--one-way", "--checksum", source, destination]
    print(f"Verifying uploaded derivatives at {destination}")
    upload_check_result = run_rclone(upload_check_command)
    if upload_check_result != 0:
        return int(upload_check_result)

    remote_files = list_remote_files(remote_target)
    if remote_files is None:
        return 1

    stale_files = sorted(remote_files - local_files)
    if stale_files:
        print(f"Removing {len(stale_files)} stale remote derivative(s) from {destination}")
        for name in stale_files:
            print(f"  {name}")
        delete_result = run_rclone(
            ["rclone", "delete", destination, "--files-from-raw", "-"],
            input_text="\n".join(stale_files) + "\n",
        )
        if delete_result != 0:
            return int(delete_result)
    else:
        print(f"No stale remote derivatives to remove from {destination}")

    check_command = ["rclone", "check", source, destination, "--checksum"]
    print(f"Verifying remote derivatives at {destination}")
    return int(run_rclone(check_command))


def load_expected_variant_paths(manifest_dir: Path) -> tuple[set[str], list[str]]:
    expected: set[str] = set()
    errors: list[str] = []

    if not manifest_dir.is_dir():
        return expected, [f"Manifest directory not found: {manifest_dir}"]

    manifest_paths = sorted(manifest_dir.glob("*.json"))
    if not manifest_paths:
        return expected, [f"No manifests found in {manifest_dir}"]

    for manifest_path in manifest_paths:
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            errors.append(f"{manifest_path}: invalid manifest: {error}")
            continue

        images = manifest.get("images") if isinstance(manifest, dict) else None
        if not isinstance(images, dict):
            errors.append(f"{manifest_path}: manifest images must be an object")
            continue

        for source_key, entry in images.items():
            variants = entry.get("variants") if isinstance(entry, dict) else None
            if not isinstance(variants, list):
                errors.append(f"{manifest_path}: images[{source_key!r}].variants must be an array")
                continue
            for variant in variants:
                if not isinstance(variant, dict):
                    errors.append(f"{manifest_path}: images[{source_key!r}] has an invalid variant")
                    continue
                for field in ("webp", "jpg"):
                    value = variant.get(field)
                    if not _is_safe_relative_path(value):
                        errors.append(f"{manifest_path}: images[{source_key!r}].{field} has an unsafe path")
                        continue
                    expected.add(value)

    return expected, errors


def _is_safe_relative_path(value: object) -> bool:
    if not isinstance(value, str) or not value:
        return False
    if value.startswith("/") or "\\" in value or "://" in value or "?" in value or "#" in value:
        return False
    if re.match(r"^[A-Za-z]:", value):
        return False
    segments = value.split("/")
    return all(segment not in ("", ".", "..") for segment in segments)


def publish_staged(args: argparse.Namespace) -> int:
    if shutil.which("rclone") is None:
        print(
            "rclone is required for --publish-staged but was not found on PATH; install and configure it first.",
            file=sys.stderr,
        )
        return 1

    expected, errors = load_expected_variant_paths(args.manifest_dir)
    if errors:
        for error in errors:
            print(error, file=sys.stderr)
        return 1

    staging_root = args.staging_dir
    if not staging_root.is_dir():
        print(f"Staging directory not found: {staging_root}", file=sys.stderr)
        return 1

    if args.publish_staged == "*":
        slugs = sorted(path.name for path in staging_root.iterdir() if path.is_dir())
        if not slugs:
            print(f"No staged collection folders found in {staging_root}", file=sys.stderr)
            return 1
    else:
        slugs = [args.publish_staged]

    plans: list[tuple[str, Path]] = []
    for slug in slugs:
        if not COLLECTION_NAME_PATTERN.fullmatch(slug):
            errors.append(f"Invalid collection slug for --publish-staged: {slug}")
            continue

        folder = staging_root / slug
        if not folder.is_dir():
            errors.append(f"Staged collection folder not found: {folder}")
            continue

        expected_files = {
            path.split("/", 1)[1] for path in expected if path.startswith(f"{slug}/")
        }
        if not expected_files:
            errors.append(f"No manifest variants found for staged collection: {slug}")
            continue

        actual_files = {path.name for path in folder.iterdir() if path.is_file()}
        missing = sorted(expected_files - actual_files)
        extra = sorted(actual_files - expected_files)
        if missing or extra:
            errors.append(
                f"Staged files for {slug} do not match its manifest "
                f"({len(missing)} missing, {len(extra)} extra)."
            )
            for name in missing:
                errors.append(f"  MISSING: {slug}/{name}")
            for name in extra:
                errors.append(f"  EXTRA: {slug}/{name}")
            continue

        plans.append((slug, folder))

    if errors:
        for error in errors:
            print(error, file=sys.stderr)
        return 1

    for slug, folder in plans:
        print(f"Publishing staged derivatives for {slug}...")
        result = publish_derivatives(args, slug, folder)
        if result != 0:
            print(
                f"Upload or verification failed for {slug}. Existing manifests are unchanged.",
                file=sys.stderr,
            )
            return 1

    print(f"Uploaded and verified {len(plans)} staged collection(s); manifests already existed.")
    return 0


def audit_remote(args: argparse.Namespace, manifest_dir: Path) -> int:
    expected, errors = load_expected_variant_paths(manifest_dir)
    if errors:
        for error in errors:
            print(error, file=sys.stderr)
        return 1

    remote_target = rclone_target(args.rclone_remote, args.r2_bucket, args.r2_key_prefix)
    remote = list_remote_files(remote_target)
    if remote is None:
        return 1

    missing = sorted(expected - remote)
    orphaned = sorted(remote - expected)

    print(
        f"Audit {remote_target}/: {len(expected)} manifest object(s), "
        f"{len(remote)} remote object(s), {len(missing)} missing, {len(orphaned)} orphaned."
    )
    for path in missing:
        print(f"MISSING: {path}")
    for path in orphaned:
        print(f"ORPHANED: {path}")

    if missing or orphaned:
        return 1
    print("Audit passed: remote objects match manifests.")
    return 0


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

    if args.publish_staged is not None:
        if args.publish or args.audit:
            print("--publish-staged cannot be combined with --publish or --audit.", file=sys.stderr)
            return 1
        if args.input_folder is not None or args.collection is not None:
            print(
                "--publish-staged does not take input_folder or collection positional arguments.",
                file=sys.stderr,
            )
            return 1
        return publish_staged(args)

    if args.audit:
        if args.publish:
            print("--audit cannot be combined with --publish.", file=sys.stderr)
            return 1
        return audit_remote(args, args.manifest_dir)

    if args.input_folder is None or args.collection is None:
        print("input_folder and collection are required unless --audit is used.", file=sys.stderr)
        return 1

    input_folder = args.input_folder
    collection = args.collection

    if args.columns is not None and args.layout != "grid":
        print("--columns can only be used with --layout grid.", file=sys.stderr)
        return 1

    if args.theme is not None:
        try:
            configured_themes = load_configured_themes()
        except ValueError as error:
            print(error, file=sys.stderr)
            return 1
        if args.theme not in configured_themes:
            print(
                f"Theme '{args.theme}' is not defined in site.config.yaml "
                f"(available themes: {', '.join(configured_themes)}).",
                file=sys.stderr,
            )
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

    if args.publish and shutil.which("rclone") is None:
        print(
            "rclone is required for --publish but was not found on PATH; install and configure it first.",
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

    staging_folder = args.staging_dir / collection
    staging_folder.mkdir(parents=True, exist_ok=True)

    manifest_images = {}
    generated_names: set[str] = set()
    for source in sources:
        entry, names = process_source(source, staging_folder, collection)
        manifest_images[source.name] = entry
        generated_names.update(names)

    remove_stale_staged_files(staging_folder, generated_names)

    manifest = {
        "schemaVersion": 1,
        "collection": collection,
        "images": manifest_images,
    }

    if args.publish:
        publish_result = publish_derivatives(args, collection, staging_folder)
        if publish_result != 0:
            print(
                "Upload or verification failed; manifest was not written and any existing manifest is unchanged.",
                file=sys.stderr,
            )
            return 1
        print("Remote verification passed; finalizing manifest.")
    else:
        print("Offline mode: manifest will be written without R2 upload verification.")

    manifest_path = write_manifest(args.manifest_dir, collection, manifest)
    print(f"Staged {len(sources)} image(s) in {staging_folder}")
    print(f"Manifest: {manifest_path}")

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
