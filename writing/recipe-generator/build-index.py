"""Builds the files behind the live recipe search (search.js) from the Cooking Dataset.

    python3 build-index.py "/path/to/Cooking_Dataset"

Writes index/ next to this script. Every file is gzipped; the browser unpacks it.
  meta.json     counts, the average recipe length, and which words have their own file
  lengths.bin   words per recipe, as 16-bit numbers
  w/<word>.bin  one common word: the recipes that use it, and how often
  b/<n>.bin     rarer words, grouped by a hash of the word
  r/<n>.bin     the recipes themselves, 128 to a file
A search downloads only the files for the words typed, then the recipes it shows.
Scoring matches BM25Okapi from rank-bm25 with its default settings.
"""
import collections, csv, gzip, json, math, pathlib, re, shutil, struct, sys

BUCKETS, PER_FILE, OWN_FILE = 512, 128, 8000   # OWN_FILE: bytes before a word gets its own file
STOPWORDS = set("give me some a an the of for with and or to in on recipe recipes please i want".split())


def tokenize(text):
    return [t for t in re.findall(r"[a-z][a-z'-]*", text.lower()) if t not in STOPWORDS]


def parse(cell):
    try:
        return [str(x).strip() for x in json.loads(cell)]
    except (ValueError, TypeError):
        return []


def varint(n):
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)
    return bytes(out)


def fnv(word):
    h = 2166136261
    for byte in word.encode():
        h = (h ^ byte) * 16777619 & 0xFFFFFFFF
    return h


def main(data):
    recipes = []
    for split in ("train", "dev", "test"):
        with open(data / f"{split}.csv", encoding="utf8", newline="") as f:
            for row in csv.DictReader(f):
                recipes.append([row["Title"].strip(), parse(row["Ingredients"]), parse(row["Recipe"])])

    lengths, postings = [], collections.defaultdict(list)
    for i, (title, ingredients, steps) in enumerate(recipes):
        words = tokenize(" ".join([title, *ingredients, *steps]))
        lengths.append(len(words))
        for word, count in collections.Counter(words).items():
            postings[word].append((i, count))

    n = len(recipes)
    idf = [math.log(n - len(p) + .5) - math.log(len(p) + .5) for p in postings.values()]

    out = pathlib.Path(__file__).resolve().parent / "index"
    if out.exists():
        shutil.rmtree(out)
    for folder in ("w", "b", "r"):
        (out / folder).mkdir(parents=True)
    def save(name, raw):
        (out / name).write_bytes(gzip.compress(raw, 9, mtime=0))

    own, buckets = [], collections.defaultdict(bytes)
    for word in sorted(postings):
        # Each recipe is stored as the gap from the one before. The lowest bit says whether a count follows.
        body, last = bytearray(), 0
        for i, count in postings[word]:
            body += varint((i - last) * 2 + (count > 1))
            if count > 1:
                body += varint(count)
            last = i
        name = word.encode()
        record = varint(len(name)) + name + varint(len(postings[word])) + varint(len(body)) + bytes(body)
        if len(record) > OWN_FILE:
            own.append(word)
            save(f"w/{word}.bin", record)
        else:
            buckets[fnv(word) % BUCKETS] += record
    for b in range(BUCKETS):
        save(f"b/{b}.bin", buckets[b])
    for i in range(0, n, PER_FILE):
        save(f"r/{i // PER_FILE}.bin", json.dumps(recipes[i:i + PER_FILE], ensure_ascii=False, separators=(",", ":")).encode())
    save("lengths.bin", struct.pack(f"<{n}H", *lengths))
    (out / "meta.json").write_text(json.dumps({
        "recipes": n, "averageLength": sum(lengths) / n, "commonWordWeight": .25 * sum(idf) / len(idf),
        "buckets": BUCKETS, "perFile": PER_FILE, "own": own}))

    files = [f for f in out.rglob("*") if f.is_file()]
    print(f"{n:,} recipes, {len(postings):,} words, {len(own)} with their own file")
    for part in ("w", "b", "r"):
        sizes = [f.stat().st_size for f in (out / part).iterdir()]
        print(f"  {part}/: {len(sizes)} files, {sum(sizes) / 1e6:.1f} MB, largest {max(sizes) / 1e3:.0f} KB")
    print(f"  lengths.bin: {(out / 'lengths.bin').stat().st_size / 1e3:.0f} KB")
    print(f"  total: {len(files)} files, {sum(f.stat().st_size for f in files) / 1e6:.1f} MB")


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
