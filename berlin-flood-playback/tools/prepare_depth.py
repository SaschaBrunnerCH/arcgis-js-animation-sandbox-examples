"""Rebuild the Berlin I elevation and depth fixture without downloading the full ZIP."""

import argparse
import base64
import hashlib
import json
import re
import warnings
from pathlib import Path

import numpy as np
from rasterio.errors import NotGeoreferencedWarning
from rasterio.io import MemoryFile
from rasterio.windows import Window
from remotezip import RemoteZip

DOI = "10.5281/zenodo.15700880"
ARCHIVE = "https://zenodo.org/records/15700880/files/UrbanFloodCast_Dataset.zip?download=1"
REGION = "UrbanFloodCast_Dataset/BerlinI"
CASE = "Block_150mm_1h"
PREFIX = f"{REGION}/Seen regions and unseen rainfall distributions/Test/{CASE}/{CASE}_"
ROW, COL, HEIGHT, WIDTH = 312, 344, 80, 104
TIMES = range(0, 7201, 300)


def encode(data):
    return base64.b64encode(data).decode("ascii")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def read_plane(archive, member):
    tiff = archive.read(member)
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", category=NotGeoreferencedWarning)
        with MemoryFile(tiff) as memory, memory.open() as raster:
            if (raster.shape != (454, 535) or raster.count != 1 or raster.dtypes != ("float32",)
                    or raster.crs is not None or not raster.transform.is_identity
                    or raster.gcps[0] or raster.nodata is not None):
                raise ValueError(f"Unexpected raster metadata: {member}")
            plane = raster.read(1, window=Window(COL, ROW, WIDTH, HEIGHT))
    if np.isinf(plane).any():
        raise ValueError(f"Unexpected infinite value: {member}")
    crop = plane.astype("<f4", copy=False).tobytes()
    return plane, {
        "member": member, "tiffSha256": sha256(tiff), "cropSha256": sha256(crop), "values": encode(crop),
    }


def prepare(output):
    with RemoteZip(ARCHIVE, timeout=30) as archive:
        members = [f"{PREFIX}{seconds}H.tif" for seconds in TIMES]
        snapshot = re.compile(re.escape(PREFIX) + r"\d+H\.tif")
        found = [name for name in archive.namelist() if snapshot.fullmatch(name)]
        if sorted(members) != sorted(found):
            raise ValueError("Berlin I depth snapshot list is not the expected 25-member sequence")
        terrain, dem = read_plane(archive, f"{REGION}/Input_BerlinI/DEM.tif")
        domain = np.isfinite(terrain)
        frames = []
        for seconds, member in zip(TIMES, members, strict=True):
            depth, source = read_plane(archive, member)
            if not np.array_equal(np.isfinite(depth), domain) or np.any(depth[domain] < 0):
                raise ValueError(f"Invalid domain or negative depth: {member}")
            frames.append({"elapsedSeconds": seconds, **source})
            print(f"Verified {seconds:4d} s: max depth {depth[domain].max():.4f} m", flush=True)

    fixture = {
        "schemaVersion": 1,
        "source": {
            "dataset": "UrbanFloodCast v3",
            "authors": "Qingsong Xu, Leon Frederik De Vos, Yilei Shi, Nils Rüther, Axel Bronstert, Xiao Xiang Zhu",
            "doi": DOI,
            "license": "https://creativecommons.org/licenses/by/4.0/",
            "archive": ARCHIVE,
            "scenario": f"Berlin I / {CASE}",
            "modifications": "Cropped matching DEM and 25 depth planes and repacked original float32 values",
        },
        "grid": {"width": WIDTH, "height": HEIGHT, "rowStart": ROW, "columnStart": COL,
                 "sourceWidth": 535, "sourceHeight": 454, "cellSizeMeters": 1},
        "encoding": "base64 / little-endian float32 row-major / NaN outside domain",
        "domain": encode(domain.astype("uint8").tobytes()),
        "terrain": dem,
        "frames": frames,
    }
    output.write_text(json.dumps(fixture, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
    print(f"Wrote {output} ({domain.sum()} in-domain cells)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Path for the generated JSON fixture")
    prepare(parser.parse_args().output)
