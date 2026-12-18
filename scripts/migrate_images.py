#!/usr/bin/env python3
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

from process_images import (
    COLLECTION_NAME_PATTERN,
    DEFAULT_MANIFEST_DIR,
    DEFAULT_STAGING_DIR,
    TARGET_LONG_EDGES,
    remove_stale_staged_files,
    variant_filenames,
    variant_fingerprint,
    write_manifest,
)

DEFAULT_SOURCE_DIR = Path("public/images")
DEFAULT_BACKUP_DIR = Path("publishing/backup/public-images")
LEGACY_TARGET_PATTERN = re.compile(r"-(\d+)\.(webp|jpg)$")


class MigrationError(Exception):
    pass


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Migrate existing committed image derivatives into fingerprinted staged files "
            "and content manifests without modifying public/images or uploading to R2."
        )
    )
    parser.add_argument(
        "--source-dir",
        type=Path,
        default=DEFAULT_SOURCE_DIR,
        help="Root of legacy derivatives/manifests (default: public/images).",
    )
    parser.add_argument(
        "--staging-dir",
        type=Path,
        default=DEFAULT_STAGING_DIR,
        help="Root staging directory for migrated derivatives (default: publishing/processed).",
    )
    parser.add_argument(
        "--manifest-dir",
        type=Path,
        default=DEFAULT_MANIFEST_DIR,
        help="Directory for migrated manifests (default: content/manifests).",
    )
    parser.add_argument(
        "--backup-dir",
        type=Path,
        default=DEFAULT_BACKUP_DIR,
        help="Local backup directory for legacy derivatives (default: publishing/backup/public-images).",
    )
    parser.add_argument(
        "--collection",
        help="Limit migration to one collection slug.",
    )
    return parser.parse_args()


def positive_int(value: object, field: str, manifest_path: Path) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or value <= 0:
        raise MigrationError(f"{manifest_path}: {field} must be a positive integer")
    return value


def legacy_filename(value: object, field: str, manifest_path: Path) -> str:
    if (
        not isinstance(value, str)
        or not value
        or value in (".", "..")
        or "/" in value
        or "\\" in value
        or Path(value).name != value
    ):
        raise MigrationError(f"{manifest_path}: {field} must be a safe legacy filename")
    return value


def legacy_target(filename: str, extension: str, manifest_path: Path, field: str) -> int:
    match = LEGACY_TARGET_PATTERN.search(filename)
    if not match or match.group(2) != extension:
        raise MigrationError(
            f"{manifest_path}: {field} must end with -600.{extension}, -1600.{extension}, or -2400.{extension}"
        )
    target = int(match.group(1))
    if target not in TARGET_LONG_EDGES:
        raise MigrationError(f"{manifest_path}: {field} has unsupported target width {target}")
    return target


def write_if_changed(path: Path, data: bytes) -> None:
    if path.exists() and path.read_bytes() == data:
        return
    path.write_bytes(data)


def migrate_collection(
    collection_dir: Path,
    staging_root: Path,
) -> tuple[dict, int, int]:
    slug = collection_dir.name
    manifest_path = collection_dir / "manifest.json"

    if not COLLECTION_NAME_PATTERN.fullmatch(slug):
        raise MigrationError(f"{manifest_path}: invalid collection slug {slug!r}")

    try:
        legacy_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise MigrationError(f"{manifest_path}: could not read legacy manifest: {error}") from error

    if not isinstance(legacy_manifest, dict):
        raise MigrationError(f"{manifest_path}: legacy manifest must be a JSON object")
    if legacy_manifest.get("schemaVersion") != 1:
        raise MigrationError(f"{manifest_path}: unsupported legacy schemaVersion")
    if legacy_manifest.get("collection") != slug:
        raise MigrationError(f"{manifest_path}: legacy collection must be {slug!r}")

    images = legacy_manifest.get("images")
    if not isinstance(images, dict) or not images:
        raise MigrationError(f"{manifest_path}: legacy manifest must contain at least one image")

    staging_folder = staging_root / slug
    staging_folder.mkdir(parents=True, exist_ok=True)
    generated_names: set[str] = set()
    migrated_images = {}

    for source_key, entry in images.items():
        if not isinstance(source_key, str):
            raise MigrationError(f"{manifest_path}: image keys must be strings")
        legacy_filename(source_key, "image key", manifest_path)
        if not isinstance(entry, dict):
            raise MigrationError(f"{manifest_path}: image {source_key!r} must be an object")

        image_width = positive_int(
            entry.get("width"), f"images[{source_key!r}].width", manifest_path
        )
        image_height = positive_int(
            entry.get("height"), f"images[{source_key!r}].height", manifest_path
        )
        variants = entry.get("variants")
        if not isinstance(variants, list) or not variants:
            raise MigrationError(f"{manifest_path}: images[{source_key!r}].variants must be a non-empty array")

        source_stem = Path(source_key).stem
        migrated_variants = []
        seen_targets: set[int] = set()

        for index, variant in enumerate(variants):
            field = f"images[{source_key!r}].variants[{index}]"
            if not isinstance(variant, dict):
                raise MigrationError(f"{manifest_path}: {field} must be an object")

            width = positive_int(variant.get("width"), f"{field}.width", manifest_path)
            height = positive_int(variant.get("height"), f"{field}.height", manifest_path)
            webp_old = legacy_filename(variant.get("webp"), f"{field}.webp", manifest_path)
            jpg_old = legacy_filename(variant.get("jpg"), f"{field}.jpg", manifest_path)
            webp_target = legacy_target(webp_old, "webp", manifest_path, f"{field}.webp")
            jpg_target = legacy_target(jpg_old, "jpg", manifest_path, f"{field}.jpg")

            if webp_target != jpg_target:
                raise MigrationError(f"{manifest_path}: {field} WebP and JPEG target widths must match")
            if webp_target in seen_targets:
                raise MigrationError(f"{manifest_path}: {field} duplicates target width {webp_target}")
            seen_targets.add(webp_target)

            try:
                webp_bytes = (collection_dir / webp_old).read_bytes()
                jpg_bytes = (collection_dir / jpg_old).read_bytes()
            except OSError as error:
                raise MigrationError(f"{manifest_path}: could not read derivative for {field}: {error}") from error

            fingerprint = variant_fingerprint(width, height, webp_bytes, jpg_bytes)
            webp_new, jpg_new = variant_filenames(source_stem, fingerprint, webp_target)
            write_if_changed(staging_folder / webp_new, webp_bytes)
            write_if_changed(staging_folder / jpg_new, jpg_bytes)
            generated_names.update((webp_new, jpg_new))

            migrated_variants.append(
                {
                    "width": width,
                    "height": height,
                    "webp": f"{slug}/{webp_new}",
                    "jpg": f"{slug}/{jpg_new}",
                }
            )

        if seen_targets != set(TARGET_LONG_EDGES):
            raise MigrationError(
                f"{manifest_path}: images[{source_key!r}] must cover exactly the "
                f"{', '.join(str(target) for target in TARGET_LONG_EDGES)} WebP+JPEG targets"
            )

        migrated_images[source_key] = {
            "width": image_width,
            "height": image_height,
            "variants": migrated_variants,
        }

    remove_stale_staged_files(staging_folder, generated_names)

    manifest = {
        "schemaVersion": 1,
        "collection": slug,
        "images": migrated_images,
    }
    return manifest, len(migrated_images), len(generated_names)


def backup_legacy_images(source_dir: Path, backup_dir: Path) -> None:
    if backup_dir.exists():
        if not backup_dir.is_dir():
            raise MigrationError(f"Backup path exists but is not a directory: {backup_dir}")
        print(f"Backup already exists; leaving unchanged: {backup_dir}")
        return

    backup_dir.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(source_dir, backup_dir)
    print(f"Backup: {backup_dir}")


def backup_existing_manifest(manifest_dir: Path, backup_root: Path, slug: str) -> None:
    existing = manifest_dir / f"{slug}.json"
    if not existing.exists():
        return
    backup_dir = backup_root / "content-manifests"
    backup_path = backup_dir / existing.name
    if backup_path.exists():
        return
    backup_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(existing, backup_path)
    print(f"Existing manifest backed up: {backup_path}")


def main() -> int:
    args = parse_args()
    source_dir = args.source_dir

    if not source_dir.is_dir():
        print(f"Legacy image directory not found: {source_dir}", file=sys.stderr)
        return 1

    collection_dirs = sorted(
        path
        for path in source_dir.iterdir()
        if path.is_dir() and (path / "manifest.json").is_file()
    )
    if args.collection:
        collection_dirs = [path for path in collection_dirs if path.name == args.collection]
        if not collection_dirs:
            print(f"Collection not found under {source_dir}: {args.collection}", file=sys.stderr)
            return 1

    if not collection_dirs:
        print(f"No legacy collection manifests found under {source_dir}", file=sys.stderr)
        return 1

    try:
        backup_legacy_images(source_dir, args.backup_dir)
    except MigrationError as error:
        print(f"Migration failed: {error}", file=sys.stderr)
        return 1

    try:
        migrated = []
        for collection_dir in collection_dirs:
            backup_existing_manifest(args.manifest_dir, args.backup_dir.parent, collection_dir.name)
            manifest, image_count, derivative_count = migrate_collection(collection_dir, args.staging_dir)
            migrated.append((collection_dir.name, manifest, image_count, derivative_count))
    except MigrationError as error:
        print(f"Migration failed: {error}", file=sys.stderr)
        return 1

    total_images = 0
    total_derivatives = 0
    for slug, manifest, image_count, derivative_count in migrated:
        manifest_path = write_manifest(args.manifest_dir, slug, manifest)
        total_images += image_count
        total_derivatives += derivative_count
        print(
            f"Migrated {slug}: {image_count} image(s), {derivative_count} derivative(s) -> "
            f"{manifest_path} and {args.staging_dir / slug}"
        )

    print(
        f"Migration complete: {len(migrated)} collection(s), {total_images} image(s), "
        f"{total_derivatives} fingerprinted derivative(s). Legacy files were not deleted."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
