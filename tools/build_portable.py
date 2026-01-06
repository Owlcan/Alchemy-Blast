import base64
import mimetypes
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
OUT_FILE = DIST / "AlchemyExplorer_portable.html"

# Files to inline (order matters)
CSS_FILES = [
    ROOT / "assets" / "css" / "style.css",
    ROOT / "assets" / "css" / "tooltip.css",
    ROOT / "assets" / "css" / "expedition.css",
]

JS_FILES = [
    ROOT / "assets" / "js" / "expedition" / "monster_logic.js",
    ROOT / "assets" / "js" / "expedition" / "expeditionapp.js",
    ROOT / "ingredients.js",
    ROOT / "recipes.js",
    ROOT / "assets" / "js" / "logbook.js",
    ROOT / "assets" / "js" / "logbook_ui.js",
    ROOT / "app.js",
    ROOT / "debug.js",
]

ASSET_DIRS = [
    ROOT / "assets" / "images",
    ROOT / "assets" / "sounds",
]


def normalize_key(s: str) -> str:
    return s.replace('\\', '/').replace('%20', ' ').strip().lower()


def guess_mime(path: Path) -> str:
    mime, _ = mimetypes.guess_type(str(path))
    if mime:
        return mime
    # Fallbacks
    ext = path.suffix.lower()
    if ext == ".webp":
        return "image/webp"
    if ext == ".gif":
        return "image/gif"
    if ext == ".png":
        return "image/png"
    if ext == ".jpg" or ext == ".jpeg":
        return "image/jpeg"
    if ext == ".wav":
        return "audio/wav"
    if ext == ".mp3":
        return "audio/mpeg"
    if ext == ".mp4":
        return "video/mp4"
    return "application/octet-stream"


def build_asset_map() -> dict[str, str]:
    asset_map: dict[str, str] = {}

    for base in ASSET_DIRS:
        if not base.exists():
            continue
        for file in base.rglob("*"):
            if not file.is_file():
                continue
            # Skip non-runtime files
            if file.name.lower().endswith(".js"):
                continue

            rel = file.relative_to(ROOT).as_posix()
            mime = guess_mime(file)
            data = base64.b64encode(file.read_bytes()).decode("ascii")
            data_url = f"data:{mime};base64,{data}"

            # Store multiple keys to tolerate case + URL-encoding differences.
            asset_map[rel] = data_url
            asset_map[normalize_key(rel)] = data_url
            asset_map[rel.replace(' ', '%20')] = data_url
            asset_map[normalize_key(rel.replace(' ', '%20'))] = data_url

    return asset_map


def replace_assets(text: str, asset_map: dict[str, str]) -> str:
    def resolve_asset(raw_path: str) -> str | None:
        key = raw_path.strip()

        # Normalize common relative prefixes used by the expedition code.
        while key.startswith("./"):
            key = key[2:]
        if key.startswith("/"):
            key = key[1:]

        # Handle CSS ../images/... patterns by mapping them to assets/images/...
        if raw_path.startswith("../images/"):
            key = "assets/images/" + raw_path[len("../images/"):]

        # Try direct, then normalized
        if key in asset_map:
            return asset_map[key]
        nk = normalize_key(key)
        if nk in asset_map:
            return asset_map[nk]

        return None

    def quoted_repl(match: re.Match) -> str:
        q = match.group("q")
        raw_path = match.group("path")

        # If bubbles mask is referenced but missing, drop it.
        if "bubbles-mask.gif" in raw_path.lower():
            return f"{q}{q}"

        resolved = resolve_asset(raw_path)
        if resolved is None:
            return match.group(0)
        return f"{q}{resolved}{q}"

    def css_url_repl(match: re.Match) -> str:
        raw_path = match.group("path")

        if "bubbles-mask.gif" in raw_path.lower():
            return "url()"

        resolved = resolve_asset(raw_path)
        if resolved is None:
            return match.group(0)
        return f"url(\"{resolved}\")"

    # Replace CSS url(...) references
    text = re.sub(
        r"url\(\s*(?P<q>['\"]?)(?P<path>(?:(?:\./)?assets/(?:images|sounds)|\.\./images)/[^'\"\)]*)(?P=q)\s*\)",
        css_url_repl,
        text,
        flags=re.IGNORECASE,
    )

    # Replace quoted asset paths (HTML attrs + JS/CSS strings). This handles parentheses in filenames.
    text = re.sub(
        r"(?P<q>['\"])(?P<path>(?:(?:\./)?assets/(?:images|sounds)|\.\./images)/[^'\"]+)(?P=q)",
        quoted_repl,
        text,
        flags=re.IGNORECASE,
    )

    # Replace any leftover absolute H:/repos/Crafting Tools/... occurrences
    text = re.sub(r"[A-Za-z]:/repos/Crafting Tools/", "", text)
    text = re.sub(r"[A-Za-z]:\\repos\\Crafting Tools\\", "", text)
    return text


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def extract_inline_style_block(html: str) -> str:
    # Keep existing inline <style> blocks (Core Styling etc)
    styles: list[str] = []
    for m in re.finditer(r"<style[^>]*>(.*?)</style>", html, flags=re.DOTALL | re.IGNORECASE):
        styles.append(m.group(1))
    return "\n\n".join(styles).strip()


def extract_body_markup(html: str) -> str:
    m = re.search(r"<body[^>]*>(.*)</body>", html, flags=re.DOTALL | re.IGNORECASE)
    if not m:
        raise RuntimeError("Could not find <body> in index.html")
    body = m.group(1)

    # Remove script tags (we'll re-add inlined JS)
    body = re.sub(r"<script[^>]*>.*?</script>", "", body, flags=re.DOTALL | re.IGNORECASE)

    # Remove stylesheet links (we'll re-add consolidated CSS)
    body = re.sub(r"<link[^>]+rel=\"stylesheet\"[^>]*>", "", body, flags=re.IGNORECASE)

    return body.strip()


def main() -> None:
    index_path = ROOT / "index.html"
    if not index_path.exists():
        raise SystemExit("index.html not found")

    DIST.mkdir(parents=True, exist_ok=True)

    asset_map = build_asset_map()

    index_html = read_text(index_path)

    inline_style_from_index = extract_inline_style_block(index_html)

    css_parts: list[str] = []
    for css_file in CSS_FILES:
        if css_file.exists():
            css_parts.append(f"/* {css_file.relative_to(ROOT).as_posix()} */\n" + read_text(css_file))

    if inline_style_from_index:
        css_parts.append("/* index.html inline styles */\n" + inline_style_from_index)

    css_all = "\n\n".join(css_parts)
    css_all = replace_assets(css_all, asset_map)

    js_parts: list[str] = []
    for js_file in JS_FILES:
        if js_file.exists():
            js_parts.append(f"// {js_file.relative_to(ROOT).as_posix()}\n" + read_text(js_file))
        else:
            js_parts.append(f"// Missing: {js_file.relative_to(ROOT).as_posix()}\n")

    js_all = "\n\n".join(js_parts)
    js_all = replace_assets(js_all, asset_map)

    # Provide the portable asset map for dynamic lookups (Audio(), etc)
    # Only include string keys (skip non-string keys if any)
    portable_map_items = []
    for k, v in asset_map.items():
        if not isinstance(k, str):
            continue
        if not k.startswith("assets/"):
            # keep normalized aliases too, but still as strings
            pass
        portable_map_items.append((k, v))
    # Sort for more stable output
    portable_map_items.sort(key=lambda kv: kv[0])
    portable_map_js = "\n".join([f"  {k!r}: {v!r}," for k, v in portable_map_items])
    portable_map_block = f"window.__PORTABLE_ASSET_URLS = {{\n{portable_map_js}\n}};"

    body_markup = extract_body_markup(index_html)
    body_markup = replace_assets(body_markup, asset_map)

    # Build final HTML
    out = f"""<!DOCTYPE html>
<html lang=\"en\">
<head>
  <meta charset=\"UTF-8\" />
  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />
  <title>Crafting Tools (Portable)</title>
  <style>\n{css_all}\n  </style>
</head>
<body>
{body_markup}

    <script>\n{portable_map_block}\n\n{js_all}\n  </script>
</body>
</html>
"""

    OUT_FILE.write_text(out, encoding="utf-8")

    size_mb = OUT_FILE.stat().st_size / (1024 * 1024)
    print(f"Wrote {OUT_FILE} ({size_mb:.1f} MB)")


if __name__ == "__main__":
    main()
