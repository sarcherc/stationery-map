#!/usr/bin/env python3
"""Generate static Open Graph share pages (share/*.html) from the Google Sheet."""

from collections import Counter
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
SHARE_DIR = Path(__file__).resolve().parent / "share"


def cell_str(row_cells: list, index: int) -> str:
    if index >= len(row_cells) or not row_cells[index]:
        return ""
    val = row_cells[index].get("v")
    return "" if val is None else str(val).strip()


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
    rows = payload.get("table", {}).get("rows", [])

    shops = []
    for row in rows:
        cells = row.get("c", [])
        name = cell_str(cells, 2)
        if not name or name == "Name":
            continue
        shops.append(
            {
                "Name": name,
                "Name(English)": cell_str(cells, 3),
                "Logo": cell_str(cells, 4),
                "Address": cell_str(cells, 5),
                "Address_en": cell_str(cells, 6),
                "District": cell_str(cells, 7),
                "District_en": cell_str(cells, 8),
                "Category": cell_str(cells, 11),
                "Remark": cell_str(cells, 13),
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


def main() -> None:
    shops = fetch_shops()
    slugged = assign_slugs(shops)

    SHARE_DIR.mkdir(parents=True, exist_ok=True)
    expected_files = {"manifest.json"}

    manifest = {}
    for shop, slug in slugged:
        filename = f"{slug}.html"
        expected_files.add(filename)
        (SHARE_DIR / filename).write_text(
            build_share_html(shop, slug), encoding="utf-8"
        )
        manifest[shop_key(shop)] = slug

    (SHARE_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    for existing in SHARE_DIR.iterdir():
        if existing.is_file() and existing.name not in expected_files:
            existing.unlink()

    print(f"Generated {len(slugged)} share pages in {SHARE_DIR}")


if __name__ == "__main__":
    main()
