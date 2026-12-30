"""Build docs/data/worm.json from the files fetched by fetch_data.py.

Needs openpyxl (pip install -r requirements.txt).
"""
import collections
import json
import pathlib
import re
import warnings

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parent.parent

# Neurons that make GABA themselves (express unc-25/GAD): Gendrel et al. 2016, eLife 5:e17686.
GABA_MAKER_CLASSES = ("DD", "VD", "RME", "AVL", "DVB", "RIS", "RIB")

MESSENGERS = {
    "GABA": "gaba",
    "Glu": "glu",
    "ACh": "ach",
    "DA": "da",
    "5-HT": "5ht",
    "tyramine": "tyr",
    "octopamine": "oct",
}


def short(name):
    """VB01 -> VB1, so the three sources agree on names."""
    return re.sub(r"^([A-Z]+)0(\d)$", r"\1\2", name.strip())


def sheet(raw, book, name):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(raw / book, read_only=True)
        return list(wb[name].iter_rows(values_only=True))


def neuron_types(raw):
    """name -> sensory | inter | motor | pharynx | other, for the 302 neurons."""
    types = {}
    for row in sheet(raw, "cook_si4.xlsx", "pharynx"):
        if row[0] and row[1] in ("interneuron", "motorneuron"):
            types[short(row[0])] = "pharynx"
    kinds = {"sensory": "sensory", "interneuron": "inter", "motorneuron": "motor", "neuron": "other"}
    for book_sheet in ("sex-shared", "hermaphrodite specific"):
        for row in sheet(raw, "cook_si4.xlsx", book_sheet):
            if row[0] and row[1] in kinds:
                types[short(row[0])] = kinds[row[1]]
    return types


def messengers(raw, neurons):
    """name -> list of {t, role, dim} from Wang et al. 2024, Supplementary file 2."""
    rows = sheet(raw, "wang_supp2.xlsx", "Supp File 2")
    head = next(i for i, r in enumerate(rows) if r[2] == "Neuron")
    first = rows[head].index("Neurotransmitter(s)")
    # The atlas names two ventral cord cells by both of their possible lineages.
    alias = {"DB1/3": "DB1", "DB3/1": "DB3"}
    out = {}
    for row in rows[head + 1:]:
        if not row[2]:
            continue
        name = short(alias.get(row[2].strip(), row[2].strip()))
        if name not in neurons:
            continue  # CAN, for one, is listed with betaine only and is kept below
        found = []
        for cell in row[first:first + 3]:
            if not cell:
                continue
            text = str(cell).strip()
            dim = text.startswith("*")
            key = next((v for k, v in MESSENGERS.items() if text.lstrip("*").startswith(k)), None)
            if key is None or text.lstrip("*").startswith("5-HTP"):
                continue  # betaine, unknown amines, the precursor 5-HTP
            borrows = ("uptake" in text and "synthesis" not in text) or "alternative" in text
            if key == "gaba" and not name.startswith(GABA_MAKER_CLASSES):
                borrows = True
            found.append({"t": key, "role": "borrows" if borrows else "makes", "dim": dim})
        out[name] = found
    missing = set(neurons) - set(out)
    if missing:
        raise SystemExit(f"no transmitter row for: {sorted(missing)}")
    return out


def positions(raw, neurons):
    """Cell body position in micrometres: [head-to-tail, dorsal-ventral, left-right]."""
    out = {}
    for name in neurons:
        path = raw / "positions" / f"{name}.cell.nml"
        text = path.read_text(encoding="utf-8")
        m = re.search(r'<proximal x="([-\d.]+)" y="([-\d.]+)" z="([-\d.]+)"', text)
        x, y, z = map(float, m.groups())
        out[name] = [round(y, 2), round(z, 2), round(x, 2)]
    return out


def matrix(raw, name, canon, book="cook_si5.xlsx"):
    rows = sheet(raw, book, name)
    cols = rows[2]
    edges = {}
    for row in rows[3:]:
        if not row[2]:
            continue
        for j in range(3, len(cols)):
            weight = row[j]
            if cols[j] and isinstance(weight, (int, float)) and weight > 0:
                edges[(canon(row[2]), canon(cols[j]))] = int(weight)
    return edges


def main(raw=ROOT / "data" / "raw"):
    types = neuron_types(raw)
    spelling = {}

    def canon(name):
        name = short(name)
        # Row and column labels differ in case for the vulval muscles (vm2aL, vm2AL).
        return name if name in types else spelling.setdefault(name.lower(), name)

    chem = matrix(raw, "hermaphrodite chemical", canon)
    gap = matrix(raw, "hermaphrodite gap jn symmetric", canon)
    if any(gap.get((b, a)) != w for (a, b), w in gap.items()):
        raise SystemExit("gap junction matrix is not symmetric")
    gap = {(a, b): w for (a, b), w in gap.items() if a <= b}

    trans = messengers(raw, types)
    pos = positions(raw, types)
    used = {n for edge in list(chem) + list(gap) for n in edge}
    muscles = sorted(n for n in used if re.match(r"[dv]BWM[LR]\d+$", n))
    others = sorted(used - set(types) - set(muscles))
    nodes = sorted(types) + muscles + others
    index = {n: i for i, n in enumerate(nodes)}

    # SI 2 counts scored synapses. SI 5 uses size weights and includes estimates.
    # Compare presence of a directed pair, never add or compare the two weights.
    if len({n.casefold() for n in nodes}) != len(nodes):
        raise ValueError("ambiguous case-insensitive cell labels")
    folded = {n.casefold(): n for n in nodes}
    scored = matrix(raw, "herm chem synapse adjacency",
                    lambda n: folded[short(n).casefold()], "cook_si2.xlsx")
    data = {
        "neurons": [{"name": n, "type": types[n], "pos": pos[n], "nt": trans[n]} for n in sorted(types)],
        "muscles": muscles,
        "others": others,
        "chem": sorted([index[a], index[b], w] for (a, b), w in chem.items()),
        "gap": sorted([index[a], index[b], w] for (a, b), w in gap.items()),
    }
    data["scored"] = [k for k, (a, b, _) in enumerate(data["chem"])
                      if (nodes[a], nodes[b]) in scored]
    print("SI 2 pairs", len(scored), "also in corrected SI 5", len(data["scored"]))
    out = ROOT / "docs" / "data" / "worm.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print("neurons", len(types), collections.Counter(types.values()))
    print("body wall muscles", len(muscles), "other cells", len(others), others)
    print("chemical", len(chem), "gap", len(gap), "bytes", out.stat().st_size)


if __name__ == "__main__":
    main()
