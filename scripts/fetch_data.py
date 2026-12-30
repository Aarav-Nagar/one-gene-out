"""Download the source files into data/raw and check each SHA-256.

Run from anywhere:  python scripts/fetch_data.py
The raw files are not committed; docs/data/worm.json is built from them by build_data.py.
"""
import concurrent.futures
import hashlib
import pathlib
import sys
import urllib.parse
import urllib.request

RAW = pathlib.Path(__file__).resolve().parent.parent / "data" / "raw"
C302 = "d542a44bf2662f79e0ad23342a959a181a920877"

FILES = {
    "cook_si2.xlsx": (
        "https://wormwiring.org/si/" + urllib.parse.quote("SI 2 Synapse adjacency matrices.xlsx"),
        "ae59aa8b4bdf8f12c3bf14bfb19e71225c3db0dbe42d9155e1f0bdf796d8f2e0",
    ),
    "cook_si5.xlsx": (
        "https://wormwiring.org/si/" + urllib.parse.quote("SI 5 Connectome adjacency matrices, corrected July 2020.xlsx"),
        "1f4fdbf84746b69b49a8da0816f52787860ce349b638dce37924ba80f90c70c9",
    ),
    "cook_si4.xlsx": (
        "https://wormwiring.org/si/" + urllib.parse.quote("SI 4 Cell lists.xlsx"),
        "f5c524407e196ba8045cfb86fb996d41730e4b899a7c24b0c525a4d2ad0a7376",
    ),
    "wang_supp2.xlsx": (
        "https://cdn.elifesciences.org/articles/95402/elife-95402-supp2-v1.xlsx",
        "ad5175b5e53748acf77c6dfff1b5efcf15ed4364091239bd2def0095544eb18c",
    ),
}
# SHA-256 over all 302 position files, concatenated in name order.
POSITIONS_SHA = "3ad1041eb9b79375b81f67c0a8701493f194c6f8a6f8caf3aebec30f0bdf708c"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "one-gene-out-data-fetch"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def neuron_names():
    """The 302 neuron names, spelled as the c302 files spell them (VB1, not VB01)."""
    sys.path.insert(0, str(pathlib.Path(__file__).parent))
    from build_data import neuron_types  # reads cook_si4.xlsx

    return sorted(neuron_types(RAW))


def check(label, data, want):
    have = hashlib.sha256(data).hexdigest()
    if have != want:
        sys.exit(f"{label}: SHA-256 is {have}, expected {want}. The source has changed.")


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    for name, (url, sha) in FILES.items():
        path = RAW / name
        data = path.read_bytes() if path.exists() else get(url)
        check(name, data, sha)
        path.write_bytes(data)
        print("ok", name)

    pos = RAW / "positions"
    pos.mkdir(exist_ok=True)

    def one(name):
        path = pos / f"{name}.cell.nml"
        if not path.exists():
            path.write_bytes(get(f"https://raw.githubusercontent.com/openworm/c302/{C302}/c302/NeuroML2/{name}.cell.nml"))
        return path.read_bytes().replace(b"\r\n", b"\n")

    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        blobs = list(pool.map(one, neuron_names()))
    check("positions", b"".join(blobs), POSITIONS_SHA)
    print("ok positions", len(blobs))


if __name__ == "__main__":
    main()
