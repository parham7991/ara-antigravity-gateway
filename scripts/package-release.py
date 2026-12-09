#!/usr/bin/env python3
"""Create a UTF-8-capable ZIP from a staged directory, without publishing it."""
import os
import sys
import zipfile
from pathlib import Path


def main(source: Path, output: Path) -> None:
    source = source.resolve(strict=True)
    output = output.resolve()
    if not source.is_dir() or output.is_relative_to(source):
        raise ValueError('Source must be a directory and output must be outside it.')
    # Open exclusively: an existing artifact is never replaced. Remove only
    # our own incomplete output if staging or integrity validation fails.
    archive = zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=9)
    try:
        with archive:
            for directory, dirs, files in os.walk(source, followlinks=False):
                dirs.sort(); files.sort()
                current = Path(directory)
                for name in dirs:
                    if (current / name).is_symlink():
                        raise ValueError('Directory symlinks are not supported in release staging.')
                for name in files:
                    file = current / name
                    if not file.resolve(strict=True).is_relative_to(source) or not file.is_file():
                        raise ValueError('File is outside the release staging directory or is not regular.')
                    archive.write(file, (Path(source.name) / file.relative_to(source)).as_posix())
        # Finalize the central directory and close the writer before reading.
        with zipfile.ZipFile(output, 'r') as verification:
            if verification.testzip() is not None:
                raise ValueError('ZIP integrity check failed.')
    except Exception:
        try:
            output.unlink()
        except OSError:
            pass
        raise


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Usage: package-release.py STAGED_ROOT OUTPUT_ZIP')
    try:
        main(Path(sys.argv[1]), Path(sys.argv[2]))
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        print(f'Packaging failed: {exc}', file=sys.stderr)
        raise SystemExit(1)
