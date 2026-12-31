#!/usr/bin/env python3
"""Generate static Open Graph share pages (share/*.html) from the Google Sheet."""

from collections import Counter
from datetime import datetime, timezone
import hashlib
import html
import json
from pathlib import Path
import re
import unicodedata
import urllib.request

SHEET_URL = (
    "https://docs.google.com/spreadsheets/d/"
    "1q1OCwmfDULPzFwB-X6hobEqiz7QTJkyO/gviz/tq?tqx=out:json"
)
BASE_URL = "https://sarcherc.github.io/stationery-map"
DEFAULT_OG_IMAGE = f"{BASE_URL}/images/og-preview.png"
REPO_ROOT = Path(__file__).resolve().parent
SHARE_DIR = REPO_ROOT / "share"
SITEMAP_PATH = REPO_ROOT / "sitemap.xml"


def cell_str(row_cells: list, index: int) -> str:
    if index is None or index >= len(row_cells) or not row_cells[index]:
        return ""
    val = row_cells[index].get("v")
    return "" if val is None else str(val).strip()


def normalize_header(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def resolve_column_map(table: dict) -> tuple[dict[str, int], bool]:
    aliases = {
        "Name": ("name", "店名", "名稱"),
        "Name(English)": ("name(english)", "name_en", "english name"),
        "Logo": ("logo",),
        "Address": ("address", "地址"),
        "Address_en": ("address_en", "address (en)", "address(english)"),
        "District": ("district", "地區"),
        "District_en": ("district_en", "district (en)", "district(english)"),
        "Category": ("category", "類別"),
        "Remark": ("remark", "備註"),
    }
    fallback = {
        "Name": 2,
        "Name(English)": 3,
        "Logo": 4,
        "Address": 5,
        "Address_en": 6,
        "District": 7,
        "District_en": 8,
        "Category": 11,
        "Remark": 13,
    }

    cols = table.get("cols", [])
    rows = table.get("rows", [])
    label_to_idx: dict[str, int] = {}
    has_col_labels = False
    for idx, col in enumerate(cols):
        label = normalize_header((col or {}).get("label", ""))
        if label:
            has_col_labels = True
            label_to_idx[label] = idx

    skip_first_row = False
    if not has_col_labels and rows:
        first_cells = rows[0].get("c", [])
        first_map = {}
        for idx, cell in enumerate(first_cells):
            if cell and cell.get("v") is not None:
                val = normalize_header(str(cell["v"]))
                if val:
                    first_map[val] = idx
        all_aliases = {a for group in aliases.values() for a in group}
        if len(all_aliases.intersection(first_map.keys())) >= 2:
            label_to_idx.update(first_map)
            skip_first_row = True

    col_map = {}
    for field, field_aliases in aliases.items():
        idx = fallback[field]
        for alias in field_aliases:
            if alias in label_to_idx:
                idx = label_to_idx[alias]
                break
        col_map[field] = idx
    return col_map, skip_first_row


def slugify_ascii(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text or "")
    ascii_only = normalized.encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", ascii_only.lower()).strip("-")


def shop_key(shop: dict) -> str:
    return f"{shop['Name']}|{shop['Address']}"


def resolve_og_image(logo: str) -> str:
    if not logo:
        return DEFAULT_OG_IMAGE
    if logo.startswith("http://") or logo.startswith("https://"):
        return logo
    cleaned = logo.lstrip("./")
    return f"{BASE_URL}/{cleaned}"


def fetch_shops() -> list[dict]:
    req = urllib.request.Request(SHEET_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8").strip()

    json_text = re.sub(
        r"^/\*O_o\*/\s*google\.visualization\.Query\.setResponse\(|\);?$",
        "",
        raw,
    )
    payload = json.loads(json_text)
    table = payload.get("table", {})
    rows = table.get("rows", [])
    col_map, skip_first_row = resolve_column_map(table)
    data_rows = rows[1:] if skip_first_row else rows

    shops = []
    for row in data_rows:
        cells = row.get("c", [])
        name = cell_str(cells, col_map["Name"])
        if not name or name == "Name":
            continue
        shops.append(
            {
                "Name": name,
                "Name(English)": cell_str(cells, col_map["Name(English)"]),
                "Logo": cell_str(cells, col_map["Logo"]),
                "Address": cell_str(cells, col_map["Address"]),
                "Address_en": cell_str(cells, col_map["Address_en"]),
                "District": cell_str(cells, col_map["District"]),
                "District_en": cell_str(cells, col_map["District_en"]),
                "Category": cell_str(cells, col_map["Category"]),
                "Remark": cell_str(cells, col_map["Remark"]),
            }
        )
    return shops


def assign_slugs(shops: list[dict]) -> list[tuple[dict, str]]:
    base_slugs = []
    for shop in shops:
        base = slugify_ascii(shop["Name(English)"]) or slugify_ascii(shop["Name"])
        if not base:
            digest = hashlib.sha1(shop_key(shop).encode("utf-8")).hexdigest()[:8]
            base = f"shop-{digest}"
        base_slugs.append(base)

    counts = Counter(base_slugs)
    used: set[str] = set()
    result: list[tuple[dict, str]] = []

    for shop, base in zip(shops, base_slugs):
        slug = base
        if counts[base] > 1:
            dist_part = slugify_ascii(shop["District_en"].split(",")[-1])
            if dist_part:
                slug = f"{base}-{dist_part}"
            if slug in used or not dist_part:
                digest = hashlib.sha1(shop_key(shop).encode("utf-8")).hexdigest()[:6]
                slug = f"{slug}-{digest}"
        while slug in used:
            digest = hashlib.sha1(f"{shop_key(shop)}|{slug}".encode("utf-8")).hexdigest()[:4]
            slug = f"{slug}-{digest}"
        used.add(slug)
        result.append((shop, slug))

    return result


def build_share_html(shop: dict, slug: str) -> str:
    zh_name = shop["Name"]
    en_name = shop["Name(English)"]
    display_name = (
        f"{zh_name} {en_name}" if en_name and en_name != zh_name else zh_name
    )
    title = f"{display_name}｜香港文具小店地圖"

    meta_parts = [p for p in (shop["Category"], shop["District"]) if p]
    summary_prefix = " · ".join(meta_parts)
    desc_parts = [p for p in (summary_prefix, shop["Address"]) if p]
    description = "｜".join(desc_parts) if desc_parts else "香港獨立文具店與風格選物店指南"
    if shop["Remark"]:
        description = f"{description}（{shop['Remark']}）"

    og_image = resolve_og_image(shop["Logo"])
    share_url = f"{BASE_URL}/share/{slug}.html"
    target_rel = f"../index.html?shop={slug}"
    target_abs = f"{BASE_URL}/?shop={slug}"

    e_title = html.escape(title, quote=True)
    e_desc = html.escape(description, quote=True)
    e_img = html.escape(og_image, quote=True)
    e_url = html.escape(share_url, quote=True)
    e_target_rel = html.escape(target_rel, quote=True)
    e_target_abs = html.escape(target_abs, quote=True)
    e_display = html.escape(display_name)
    e_addr = html.escape(shop["Address"])
    e_cat = html.escape(shop["Category"])
    js_target = json.dumps(target_rel)

    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{e_title}</title>

  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="香港文具小店地圖 Indie Stationery Store Map" />
  <meta property="og:url" content="{e_url}" />
  <meta property="og:title" content="{e_title}" />
  <meta property="og:description" content="{e_desc}" />
  <meta property="og:image" content="{e_img}" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{e_title}" />
  <meta name="twitter:description" content="{e_desc}" />
  <meta name="twitter:image" content="{e_img}" />

  <link rel="canonical" href="{e_target_abs}" />
  <meta http-equiv="refresh" content="0; url={e_target_rel}" />
  <script>window.location.replace({js_target});</script>
  <style>
    body {{
      font-family: system-ui, -apple-system, "PingFang HK", "Microsoft JhengHei", sans-serif;
      background: #f7f4ee;
      color: #451c03;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
      margin: 0;
      padding: 20px;
    }}
    .preview-card {{
      background: #fff;
      border: 1px solid #e4dcd0;
      border-radius: 14px;
      padding: 24px;
      max-width: 420px;
      width: 100%;
      box-shadow: 0 4px 16px rgba(69, 28, 3, 0.08);
      text-align: center;
    }}
    .preview-card h1 {{ margin: 0 0 8px; font-size: 20px; color: #6e380b; }}
    .preview-card p {{ margin: 6px 0; font-size: 14px; color: #555; }}
    .preview-card .badge {{
      display: inline-block;
      background: #eef6ff;
      color: #6e380b;
      font-size: 12px;
      padding: 3px 10px;
      border-radius: 999px;
      margin-bottom: 10px;
    }}
    .preview-card a {{
      display: inline-block;
      margin-top: 14px;
      padding: 10px 18px;
      background: #6e380b;
      color: #fff;
      text-decoration: none;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 600;
    }}
  </style>
</head>
<body>
  <div class="preview-card">
    <span class="badge">{e_cat}</span>
    <h1>{e_display}</h1>
    <p>{e_addr}</p>
    <p>正在前往文具小店地圖…</p>
    <a href="{e_target_rel}">立即開啟小店資訊</a>
  </div>
</body>
</html>
"""


def write_sitemap(slugs: list[str]) -> None:
    lastmod = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S+00:00")
    entries = [
        (f"{BASE_URL}/", "1.0000"),
        (f"{BASE_URL}/about.html", "0.8000"),
    ]
    for slug in sorted(set(slugs)):
        entries.append((f"{BASE_URL}/share/{slug}.html", "0.7000"))

    url_blocks = "\n".join(
        f"  <url>\n"
        f"    <loc>{html.escape(loc)}</loc>\n"
        f"    <lastmod>{lastmod}</lastmod>\n"
        f"    <priority>{priority}</priority>\n"
        f"  </url>"
        for loc, priority in entries
    )

    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"{url_blocks}\n"
        "</urlset>\n"
    )
    SITEMAP_PATH.write_text(xml, encoding="utf-8")


def main() -> None:
    shops = fetch_shops()
    slugged = assign_slugs(shops)

    SHARE_DIR.mkdir(parents=True, exist_ok=True)
    expected_files = {"manifest.json"}

    manifest = {}
    slugs = []
    for shop, slug in slugged:
        filename = f"{slug}.html"
        expected_files.add(filename)
        (SHARE_DIR / filename).write_text(
            build_share_html(shop, slug), encoding="utf-8"
        )
        manifest[shop_key(shop)] = slug
        slugs.append(slug)

    (SHARE_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    for existing in SHARE_DIR.iterdir():
        if existing.is_file() and existing.name not in expected_files:
            existing.unlink()

    write_sitemap(slugs)
    print(f"Generated {len(slugged)} share pages in {SHARE_DIR} and updated {SITEMAP_PATH}")


if __name__ == "__main__":
    main()

