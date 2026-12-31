#!/usr/bin/env python3
"""Sync Google Sheets to static JSON caches, OG preview cards, share pages, and sitemap.xml."""

from collections import Counter
from datetime import datetime, timezone
import hashlib
import html
import json
from pathlib import Path
import re
import unicodedata
import urllib.request

try:
    from PIL import Image, ImageDraw, ImageFont
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

SHOPS_SHEET_URL = (
    "https://docs.google.com/spreadsheets/d/"
    "1q1OCwmfDULPzFwB-X6hobEqiz7QTJkyO/gviz/tq?tqx=out:json"
)
EVENTS_SHEET_URL = (
    "https://docs.google.com/spreadsheets/d/"
    "1Nch0RpHdftPL4GGANMvLUaL9uFKjzBIoKInhef3wXDk/gviz/tq?tqx=out:json&sheet=event&gid=0"
)
BASE_URL = "https://sarcherc.github.io/stationery-map"
DEFAULT_OG_IMAGE = f"{BASE_URL}/images/og-preview.png"

REPO_ROOT = Path(__file__).resolve().parent
SHARE_DIR = REPO_ROOT / "share"
OG_DIR = SHARE_DIR / "og"
DATA_DIR = REPO_ROOT / "data"
IMAGES_DIR = REPO_ROOT / "images"
SITEMAP_PATH = REPO_ROOT / "sitemap.xml"

CATEGORY_PINS = {
    "文具選物店": "pin_1.png",
    "民生文具店": "pin_2.png",
    "風格文具店": "pin_3.png",
    "筆店": "pin_4.png",
    "文具博物館": "pin_5.png",
}

BOLD_FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
]
REGULAR_FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
]


def cell_str(row_cells: list, index: int) -> str:
    if index is None or index >= len(row_cells) or not row_cells[index]:
        return ""
    val = row_cells[index].get("v")
    return "" if val is None else str(val).strip()


def cell_gviz_date(row_cells: list, index: int) -> str:
    if index is None or index >= len(row_cells) or not row_cells[index]:
        return ""
    cell = row_cells[index]
    val = cell.get("v")
    if isinstance(val, str) and val.startswith("Date("):
        nums = re.findall(r"\d+", val)
        if len(nums) >= 3:
            y = int(nums[0])
            m = int(nums[1]) + 1
            d = int(nums[2])
            return f"{y:04d}-{m:02d}-{d:02d}"
    fmt = cell.get("f")
    if fmt:
        return str(fmt).strip()
    return "" if val is None else str(val).strip()


def normalize_header(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def resolve_column_map(
    table: dict, aliases: dict[str, tuple[str, ...]], fallback: dict[str, int]
) -> tuple[dict[str, int], bool]:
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
        idx = fallback.get(field)
        for alias in field_aliases:
            if alias in label_to_idx:
                idx = label_to_idx[alias]
                break
        col_map[field] = idx
    return col_map, skip_first_row


def fetch_gviz_table(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8").strip()

    json_text = re.sub(
        r"^/\*O_o\*/\s*google\.visualization\.Query\.setResponse\(|\);?$",
        "",
        raw,
    )
    return json.loads(json_text).get("table", {})


def slugify_ascii(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text or "")
    ascii_only = normalized.encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", ascii_only.lower()).strip("-")


def shop_key(shop: dict) -> str:
    return f"{shop['Name']}|{shop['Address']}"


def fetch_shops() -> list[dict]:
    table = fetch_gviz_table(SHOPS_SHEET_URL)
    rows = table.get("rows", [])
    aliases = {
        "Name": ("name", "店名", "名稱"),
        "Name(English)": ("name(english)", "name_en", "english name"),
        "Logo": ("logo",),
        "Address": ("address", "地址"),
        "Address_en": ("address_en", "address (en)", "address(english)"),
        "District": ("district", "地區"),
        "District_en": ("district_en", "district (en)", "district(english)"),
        "Website": ("website", "網站"),
        "IG": ("ig", "instagram"),
        "Category": ("category", "類別"),
        "Category_en": ("category_en", "category (en)", "category(english)"),
        "Remark": ("remark", "備註"),
        "Remark_en": ("remark_en", "remark (en)", "remark(english)"),
        "MapSite": ("mapsite", "map site", "google maps", "google map"),
        "Lat": ("lat", "latitude"),
        "Lng": ("lng", "lon", "longitude"),
        "Blog": ("blog", "article", "文章"),
    }
    fallback = {
        "Name": 2,
        "Name(English)": 3,
        "Logo": 4,
        "Address": 5,
        "Address_en": 6,
        "District": 7,
        "District_en": 8,
        "Website": 9,
        "IG": 10,
        "Category": 11,
        "Category_en": 12,
        "Remark": 13,
        "Remark_en": 14,
        "MapSite": 16,
        "Lat": 17,
        "Lng": 18,
        "Blog": 19,
    }
    col_map, skip_first_row = resolve_column_map(table, aliases, fallback)
    data_rows = rows[1:] if skip_first_row else rows

    shops = []
    for row in data_rows:
        cells = row.get("c", [])
        name = cell_str(cells, col_map["Name"])
        if not name or name == "Name":
            continue
        shops.append({field: cell_str(cells, col_map[field]) for field in aliases})
    return shops


def fetch_events() -> list[dict]:
    table = fetch_gviz_table(EVENTS_SHEET_URL)
    rows = table.get("rows", [])
    aliases = {
        "name": ("name", "event", "活動名稱", "名稱"),
        "dateStart": ("datestart", "date_start", "start date", "開始日期"),
        "dateEnd": ("dateend", "date_end", "end date", "結束日期"),
        "weekDay": ("weekday", "星期"),
        "venue": ("venue", "場地"),
        "address": ("address", "地址"),
        "mapSite": ("mapsite", "map site", "google map", "google maps"),
        "host": ("host", "organizer", "主辦"),
        "site": ("site", "website", "link", "網站"),
        "remark": ("remark", "備註"),
        "type": ("type", "類別"),
        "lat": ("lat", "latitude"),
        "lng": ("lng", "lon", "longitude"),
    }
    fallback = {
        "name": 0,
        "dateStart": 1,
        "dateEnd": 2,
        "weekDay": 3,
        "venue": 4,
        "address": 5,
        "mapSite": 6,
        "host": 7,
        "site": 8,
        "remark": 9,
        "type": 10,
        "lat": 11,
        "lng": 12,
    }
    col_map, skip_first_row = resolve_column_map(table, aliases, fallback)
    data_rows = rows[1:] if skip_first_row else rows

    events = []
    for row in data_rows:
        cells = row.get("c", [])
        name = cell_str(cells, col_map["name"])
        if not name or name == "--" or name.lower() == "name":
            continue
        d_start = cell_gviz_date(cells, col_map["dateStart"])
        d_end = cell_gviz_date(cells, col_map["dateEnd"])
        events.append(
            {
                "name": name,
                "dateStart": d_start,
                "dateEnd": d_end,
                "date_end": d_end,
                "weekDay": cell_str(cells, col_map["weekDay"]),
                "venue": cell_str(cells, col_map["venue"]),
                "address": cell_str(cells, col_map["address"]),
                "mapSite": cell_str(cells, col_map["mapSite"]),
                "host": cell_str(cells, col_map["host"]),
                "site": cell_str(cells, col_map["site"]),
                "remark": cell_str(cells, col_map["remark"]),
                "type": cell_str(cells, col_map["type"]),
                "lat": cell_str(cells, col_map["lat"]),
                "lng": cell_str(cells, col_map["lng"]),
            }
        )
    return events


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


def load_font(candidates: list[str], size: int, index: int = 2):
    """Load CJK font (index 2/3 prefers TC/HK in Noto TTC collections)."""
    for path in candidates:
        if not Path(path).exists():
            continue
        for ttc_idx in (index, 0):
            try:
                return ImageFont.truetype(path, size=size, index=ttc_idx)
            except OSError:
                continue
    return ImageFont.load_default()


def wrap_text(draw, text: str, font, max_width: int, max_lines: int = 2) -> list[str]:
    if not text:
        return []
    lines = []
    current = ""
    for ch in text:
        trial = current + ch
        bbox = draw.textbbox((0, 0), trial, font=font)
        if bbox[2] - bbox[0] <= max_width or not current:
            current = trial
        else:
            lines.append(current.strip())
            current = ch
            if len(lines) >= max_lines:
                break
    if current and len(lines) < max_lines:
        lines.append(current.strip())
    elif current and lines:
        lines[-1] = lines[-1].rstrip(" .，,") + "…"
    return lines


def generate_og_card(shop: dict, slug: str) -> str:
    """Generate a unified 1200x630 vintage stationery OG card PNG and return its public URL."""
    if not HAS_PIL:
        return DEFAULT_OG_IMAGE

    OG_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OG_DIR / f"{slug}.png"

    W, H = 1200, 630
    img = Image.new("RGB", (W, H), "#faf6f0")
    draw = ImageDraw.Draw(img)

    # Outer terracotta accent frame & warm inner stationery card
    draw.rectangle([0, 0, W, 16], fill="#a6622b")
    draw.rectangle([0, H - 16, W, H], fill="#a6622b")
    draw.rounded_rectangle([38, 42, W - 38, H - 42], radius=24, fill="#fffdf9", outline="#d4c4b2", width=3)

    # Subtle decorative vertical rule on the right
    draw.line([(850, 88), (850, H - 88)], fill="#ece2d4", width=2)

    # Site header branding (logo + title)
    logo_path = IMAGES_DIR / "logo.png"
    brand_x = 80
    if logo_path.exists():
        logo = Image.open(logo_path).convert("RGBA").resize((56, 56), Image.Resampling.LANCZOS)
        img.paste(logo, (brand_x, 76), logo)
        brand_x += 72

    font_brand_zh = load_font(BOLD_FONT_CANDIDATES, 26)
    font_brand_en = load_font(REGULAR_FONT_CANDIDATES, 18)
    draw.text((brand_x, 76), "香港文具小店地圖", fill="#6e380b", font=font_brand_zh)
    draw.text((brand_x, 110), "Indie Stationery Store Map (HK)", fill="#8b6b50", font=font_brand_en)

    # Category badge & district
    font_badge = load_font(BOLD_FONT_CANDIDATES, 22)
    font_district = load_font(REGULAR_FONT_CANDIDATES, 22)
    y = 180
    cat_text = shop.get("Category") or "文具小店"
    bbox = draw.textbbox((0, 0), cat_text, font=font_badge)
    badge_w = (bbox[2] - bbox[0]) + 34
    badge_h = 42
    draw.rounded_rectangle([80, y, 80 + badge_w, y + badge_h], radius=21, fill="#f0e4d8", outline="#d4c4b2", width=1)
    draw.text((97, y + 7), cat_text, fill="#6e380b", font=font_badge)

    dist_text = (shop.get("District") or "").replace(",", " · ").replace("，", " · ")
    if dist_text:
        draw.text((80 + badge_w + 18, y + 8), dist_text, fill="#7a5c43", font=font_district)

    # Store name (main + English subtitle)
    y += 66
    zh_name = shop.get("Name", "")
    en_name = shop.get("Name(English)", "")
    title_size = 52 if len(zh_name) <= 10 else (44 if len(zh_name) <= 15 else 36)
    font_title = load_font(BOLD_FONT_CANDIDATES, title_size)
    title_lines = wrap_text(draw, zh_name, font_title, max_width=720, max_lines=2)
    for line in title_lines:
        draw.text((80, y), line, fill="#451c03", font=font_title)
        y += title_size + 12

    if en_name and en_name != zh_name:
        font_sub = load_font(REGULAR_FONT_CANDIDATES, 26)
        sub_lines = wrap_text(draw, en_name, font_sub, max_width=720, max_lines=1)
        if sub_lines:
            draw.text((80, y), sub_lines[0], fill="#8b6b50", font=font_sub)
            y += 42

    # Address
    y += 14
    font_addr = load_font(REGULAR_FONT_CANDIDATES, 24)
    addr_lines = wrap_text(draw, shop.get("Address", ""), font_addr, max_width=720, max_lines=2)
    for line in addr_lines:
        draw.text((80, y), line, fill="#4a433a", font=font_addr)
        y += 34

    # Optional Remark
    remark = shop.get("Remark", "")
    if remark and y < 500:
        y += 10
        font_remark = load_font(REGULAR_FONT_CANDIDATES, 20)
        rem_lines = wrap_text(draw, f"* {remark}", font_remark, max_width=690, max_lines=1)
        if rem_lines:
            rb = draw.textbbox((0, 0), rem_lines[0], font=font_remark)
            rw = min(720, (rb[2] - rb[0]) + 28)
            draw.rounded_rectangle([80, y, 80 + rw, y + 36], radius=8, fill="#fdf5df", outline="#e8d4a2", width=1)
            draw.text((94, y + 6), rem_lines[0], fill="#8b5a2b", font=font_remark)

    # Right decorative stamp + category pin
    cx, cy = 1005, 290
    draw.ellipse([cx - 108, cy - 108, cx + 108, cy + 108], fill="#faf3e8", outline="#d4c4b2", width=3)
    draw.ellipse([cx - 94, cy - 94, cx + 94, cy + 94], outline="#e8dac6", width=2)
    pin_file = CATEGORY_PINS.get(shop.get("Category", "").strip(), "pin_1.png")
    pin_path = IMAGES_DIR / pin_file
    if pin_path.exists():
        pin_im = Image.open(pin_path).convert("RGBA").resize((126, 126), Image.Resampling.LANCZOS)
        img.paste(pin_im, (cx - 63, cy - 63), pin_im)

    font_stamp = load_font(REGULAR_FONT_CANDIDATES, 18)
    stamp_label = "S.ARCHER.C"
    sb = draw.textbbox((0, 0), stamp_label, font=font_stamp)
    draw.text((cx - (sb[2] - sb[0]) // 2, cy + 128), stamp_label, fill="#9a7d65", font=font_stamp)

    # Footer URL hint
    font_url = load_font(REGULAR_FONT_CANDIDATES, 18)
    draw.text((80, H - 92), "sarcherc.github.io/stationery-map", fill="#9a7d65", font=font_url)

    quantized = img.quantize(colors=128, method=Image.Quantize.MEDIANCUT)
    quantized.save(out_path, format="PNG", optimize=True)
    return f"{BASE_URL}/share/og/{slug}.png"


def build_share_html(shop: dict, slug: str, og_image: str) -> str:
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
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />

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
      background: #f5ece2;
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


def write_static_data_caches(shops: list[dict], events: list[dict]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    updated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    (DATA_DIR / "shops.json").write_text(
        json.dumps({"updated_at": updated_at, "shops": shops}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (DATA_DIR / "events.json").write_text(
        json.dumps({"updated_at": updated_at, "events": events}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def main() -> None:
    shops = fetch_shops()
    try:
        events = fetch_events()
    except Exception as exc:
        print(f"Warning: failed to fetch events sheet ({exc}); writing empty events cache.")
        events = []

    write_static_data_caches(shops, events)

    slugged = assign_slugs(shops)
    SHARE_DIR.mkdir(parents=True, exist_ok=True)
    expected_share_files = {"manifest.json"}
    expected_og_files: set[str] = set()

    manifest = {}
    slugs = []
    for shop, slug in slugged:
        og_url = generate_og_card(shop, slug)
        if HAS_PIL:
            expected_og_files.add(f"{slug}.png")

        filename = f"{slug}.html"
        expected_share_files.add(filename)
        (SHARE_DIR / filename).write_text(
            build_share_html(shop, slug, og_url), encoding="utf-8"
        )
        manifest[shop_key(shop)] = slug
        slugs.append(slug)

    (SHARE_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    for existing in SHARE_DIR.iterdir():
        if existing.is_file() and existing.name not in expected_share_files:
            existing.unlink()

    if OG_DIR.exists():
        for existing in OG_DIR.iterdir():
            if existing.is_file() and existing.name not in expected_og_files:
                existing.unlink()

    write_sitemap(slugs)
    print(
        f"Synced {len(slugged)} shops & {len(events)} events -> "
        f"{DATA_DIR}, {SHARE_DIR}, {OG_DIR if HAS_PIL else '(OG skipped)'}, {SITEMAP_PATH}"
    )


if __name__ == "__main__":
    main()
