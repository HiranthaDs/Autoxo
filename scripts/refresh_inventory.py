"""Refresh discovery URLs and compact row hints from the public inventory export."""
import csv
import io
import json
import re
import heapq
from html import escape
import tempfile
from pathlib import Path
from urllib.request import urlopen
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://www.autoxolk.com/"
SHEET = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRGPKKamkASSw_G9ojfqzti7LjdcdESVI1mbEXqiJ24uYvSVkPc6LpgCUfbOZixYy9gGJkvDdQHIHQ8/pub?output=csv"
PAGES = ["", "all-vehicles.html", "aboutus.html", "contactus.html", "import-car.html",
         "vehicle-import.html", "Seltos.html", "syros.html", "taisor.html", "tcross.html", "vezel.html", "fronx.html"]


def sitemap(path, urls, index=False):
    root = ET.Element("sitemapindex" if index else "urlset",
                      xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for url in urls:
        entry = ET.SubElement(root, "sitemap" if index else "url")
        ET.SubElement(entry, "loc").text = SITE + url
    ET.indent(root)
    ET.ElementTree(root).write(path, encoding="utf-8", xml_declaration=True)


def directory_page(directory, number, entries, has_next):
    filename = f"browse-{number}.html"
    previous = f'<a href="browse-{number - 1}.html">Previous vehicles</a>' if number > 1 else ""
    following = f'<a href="browse-{number + 1}.html">Next vehicles</a>' if has_next else ""
    title = f"Vehicle inventory in Sri Lanka | Page {number} | Autoxo"
    rows = []
    for slug, car in entries:
        name = " ".join(car[k] for k in ("year", "brand", "model", "grade") if car[k])
        price = car["price"]
        if re.fullmatch(r"[0-9,.]+", price) and price.strip("0,."):
            price = "Rs " + price
        else:
            price = "Contact for price"
        facts = " / ".join(filter(None, [car["condition"], car["fuel_type"], car["transmission"],
                                           car["availability"], price]))
        rows.append(f'<li><a href="../car-details.html?car={slug}">{escape(name)}</a><p>{escape(facts)}</p></li>')
    contents = "\n".join(rows) or "<li>No listed vehicles.</li>"
    (directory / filename).write_text(f"""<!doctype html>
<html lang="en-LK"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><link rel="canonical" href="{SITE}inventory-index/{filename}">
<meta name="description" content="Browse Autoxo vehicle specifications and listed prices in Sri Lanka, page {number}.">
<style>body{{max-width:54rem;margin:auto;padding:2rem 1.25rem;font:1rem/1.55 system-ui;color:#27272a}}a{{color:#862b22}}
li{{padding:.85rem 0;border-bottom:1px solid #ddd}}li a{{font-weight:650}}p{{margin:.2rem 0}}nav{{display:flex;gap:2rem;margin:2rem 0}}</style>
<script defer src="../december-snow.js"></script></head><body><a href="../">Autoxo Motor Cars</a><main>
<h1>Vehicle inventory in Sri Lanka</h1><p>Page {number}. Call <a href="tel:+94770304276">077 030 4276</a> to confirm the listed price and availability before visiting the Boralesgamuwa showroom. <a href="../all-vehicles.html">Filter the live inventory</a>.</p>
<ul>{contents}</ul><nav aria-label="Inventory pages">{previous}{following}</nav></main></body></html>""", encoding="utf-8")
    return "inventory-index/" + filename


def generate(source, output):
    rows = csv.DictReader(source)
    required = {"ID", "brand", "model", "year", "engine_capacity_cc", "price"}
    if not required.issubset(rows.fieldnames or []):
        raise ValueError("Inventory export has unexpected headers")
    hints = []
    preview = []
    fields = ("ID", "brand", "model", "grade", "type", "year", "mileage_km", "fuel_type",
              "transmission", "color", "engine_capacity_cc", "condition", "price", "image1", "availability")
    urls = list(PAGES)
    maps = []
    entries = []
    directory_number = 1
    directory = output / "inventory-index"
    directory.mkdir(exist_ok=True)

    def flush():
        filename = "vehicles-" + str(len(maps) + 1) + ".xml"
        sitemap(output / filename, urls)
        maps.append(filename)
        urls.clear()

    for number, car in enumerate(rows, 2):
        key = car["ID"].strip()
        if not key:
            continue
        slug = re.sub("[^a-z0-9]+", "-", "-".join(car[k].strip() for k in ("brand", "model", "year", "ID")).lower())
        urls.append("car-details.html?car=" + slug)
        summary = {field: (car.get(field) or "").strip() for field in fields}
        if len(entries) == 100:
            urls.append(directory_page(directory, directory_number, entries, True))
            directory_number += 1
            entries.clear()
        entries.append((slug, summary))
        priority = (summary["availability"].lower() != "sold", int(key) if key.isdigit() else 0, -number)
        heapq.heappush(preview, (priority, summary))
        if len(preview) > 12:
            heapq.heappop(preview)
        # Visualization queries omit minority text values in otherwise numeric columns.
        overrides = {}
        for field in ("year", "mileage_km", "engine_capacity_cc", "price"):
            value = (car.get(field) or "").strip()
            if value and not re.fullmatch(r"[\d,.\s+-]+", value):
                overrides[field] = value
        hints.append((key, [number, overrides] if overrides else [number]))
        if len(urls) >= 10000:
            flush()
    urls.append(directory_page(directory, directory_number, entries, False))
    flush()
    sitemap(output / "sitemap.xml", maps, index=True)

    first_page = {"rows": [car for _, car in sorted(preview, reverse=True)], "total": len(hints)}
    (directory / "preview.json").write_text(json.dumps(first_page, separators=(",", ":")), encoding="utf-8")
    hints.sort(key=lambda item: item[0])
    bounds = []
    for i in range(0, len(hints), 256):
        chunk = hints[i:i + 256]
        bounds.append(chunk[-1][0])
        (directory / f"rows-{i // 256}.json").write_text(json.dumps(dict(chunk), separators=(",", ":")), encoding="utf-8")
    (directory / "index.json").write_text(json.dumps({"bounds": bounds, "headers": rows.fieldnames}, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    # Build and validate before replacing any existing index.
    with tempfile.TemporaryDirectory(dir=ROOT) as work:
        output = Path(work)
        with urlopen(SHEET, timeout=120) as response:
            generate(io.TextIOWrapper(response, encoding="utf-8-sig", newline=""), output)
        (ROOT / "inventory-index").mkdir(exist_ok=True)
        generated = {file.relative_to(output) for file in output.rglob("*") if file.is_file()}
        for relative in sorted(generated):
            (output / relative).replace(ROOT / relative)
        for pattern in ("vehicles-*.xml", "inventory-index/rows-*.json", "inventory-index/browse-*.html"):
            for old in ROOT.glob(pattern):
                if old.relative_to(ROOT) not in generated:
                    old.unlink()
