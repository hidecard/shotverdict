#!/usr/bin/env python3
"""Regenerate the embedded fixture fonts in fixtures/*.html.

Two fonts are embedded as base64 data URIs so the complex-script
fixtures render identically on every machine (including CI runners
with no Myanmar/Thai/Arabic system fonts):

1. PadaukSub — a subset of Padauk (OFL, https://software.sil.org/padauk/)
   covering exactly the Myanmar text used in the fixtures, so the
   "clean Myanmar" page renders real glyphs everywhere.
2. NotoThaiSub / NotoKhmerSub — subsets of Noto Sans Thai / Noto Sans
   Khmer (OFL) covering exactly the Thai/Khmer text in
   fixtures/thai-khmer-clean.html (contributed in PR #5), so the
   clean Thai/Khmer page renders real glyphs everywhere.
3. TofuBox — a DejaVu Sans subset (permissive license) whose cmap maps
   Myanmar/Thai/Arabic/Devanagari/Bengali/Tamil/Telugu/Malayalam/Kannada/Gujarati/Gurmukhi/Odia/Sinhala/Hebrew/Armenian/Georgian/Greek/Cyrillic/Cherokee/Mongolian/Tibetan/Thaana/Syriac/Ethiopic/Khmer/Lao codepoints (and
   U+FFFF) to the hollow-box glyph. On a machine with full system-font
   coverage a Latin-only stack does NOT produce tofu (the browser
   falls back per-glyph), so this synthetic font reproduces the
   rendered outcome of "no font in the chain has the glyph"
   deterministically.

Requires: pip install fonttools brotli, a Padauk-Regular.ttf and a
DejaVuSans.ttf (paths below, override with PADAUK_TTF / DEJAVU_TTF),
plus NotoSansThai/Khmer/Lao/Arabic/Devanagari/Ethiopic/Bengali/
Tamil/Telugu/Malayalam/Kannada/Gujarati/Gurmukhi/Oriya/Sinhala/Hebrew/Armenian/Georgian/Cherokee/Mongolian-Regular.ttf and
NotoSerifTibetan-Regular.ttf, NotoSansThaana/Syriac-Regular.ttf (Greek/Cyrillic use NotoSans-Regular.ttf) for those subsets (override with THAI_TTF /
KHMER_TTF / LAO_TTF / ARABIC_TTF / DEVANAGARI_TTF / ETHIOPIC_TTF /
BENGALI_TTF / TAMIL_TTF / TELUGU_TTF / MALAYALAM_TTF / KANNADA_TTF / GUJARATI_TTF / GURMUKHI_TTF / ORIYA_TTF / SINHALA_TTF / HEBREW_TTF / ARMENIAN_TTF / GEORGIAN_TTF / GREEK_TTF / CYRILLIC_TTF / CHEROKEE_TTF / MONGOLIAN_TTF / TIBETAN_TTF / THAANA_TTF / SYRIAC_TTF; skipped with a warning when missing).

Usage: python3 scripts/make-fixture-fonts.py
"""

import base64
import io
import os
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "fixtures"

PADAUK = os.environ.get(
    "PADAUK_TTF", str(Path.home() / ".fonts" / "Padauk-Regular.ttf")
)
DEJAVU = os.environ.get(
    "DEJAVU_TTF", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
)
THAI = os.environ.get(
    "THAI_TTF", "/usr/share/fonts/truetype/noto/NotoSansThai-Regular.ttf"
)
KHMER = os.environ.get(
    "KHMER_TTF", "/usr/share/fonts/truetype/noto/NotoSansKhmer-Regular.ttf"
)
LAO = os.environ.get(
    "LAO_TTF", "/usr/share/fonts/truetype/noto/NotoSansLao-Regular.ttf"
)
ARABIC = os.environ.get(
    "ARABIC_TTF", "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"
)
DEVANAGARI = os.environ.get(
    "DEVANAGARI_TTF",
    "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
)
ETHIOPIC = os.environ.get(
    "ETHIOPIC_TTF", "/usr/share/fonts/truetype/noto/NotoSansEthiopic-Regular.ttf"
)
BENGALI = os.environ.get(
    "BENGALI_TTF", "/usr/share/fonts/truetype/noto/NotoSansBengali-Regular.ttf"
)
TAMIL = os.environ.get(
    "TAMIL_TTF", "/usr/share/fonts/truetype/noto/NotoSansTamil-Regular.ttf"
)
SINHALA = os.environ.get(
    "SINHALA_TTF", "/usr/share/fonts/truetype/noto/NotoSansSinhala-Regular.ttf"
)
HEBREW = os.environ.get(
    "HEBREW_TTF", "/usr/share/fonts/truetype/noto/NotoSansHebrew-Regular.ttf"
)
ARMENIAN = os.environ.get(
    "ARMENIAN_TTF", "/usr/share/fonts/truetype/noto/NotoSansArmenian-Regular.ttf"
)
GEORGIAN = os.environ.get(
    "GEORGIAN_TTF", "/usr/share/fonts/truetype/noto/NotoSansGeorgian-Regular.ttf"
)
GREEK = os.environ.get(
    "GREEK_TTF", "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"
)
CYRILLIC = os.environ.get(
    "CYRILLIC_TTF", "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"
)
CHEROKEE = os.environ.get(
    "CHEROKEE_TTF",
    "/usr/share/fonts/truetype/noto/NotoSansCherokee-Regular.ttf",
)
MONGOLIAN = os.environ.get(
    "MONGOLIAN_TTF",
    "/usr/share/fonts/truetype/noto/NotoSansMongolian-Regular.ttf",
)
TIBETAN = os.environ.get(
    "TIBETAN_TTF",
    "/usr/share/fonts/truetype/noto/NotoSerifTibetan-Regular.ttf",
)
THAANA = os.environ.get(
    "THAANA_TTF", "/usr/share/fonts/truetype/noto/NotoSansThaana-Regular.ttf"
)
SYRIAC = os.environ.get(
    "SYRIAC_TTF", "/usr/share/fonts/truetype/noto/NotoSansSyriac-Regular.ttf"
)
TELUGU = os.environ.get(
    "TELUGU_TTF", "/usr/share/fonts/truetype/noto/NotoSansTelugu-Regular.ttf"
)
MALAYALAM = os.environ.get(
    "MALAYALAM_TTF",
    "/usr/share/fonts/truetype/noto/NotoSansMalayalam-Regular.ttf",
)
KANNADA = os.environ.get(
    "KANNADA_TTF", "/usr/share/fonts/truetype/noto/NotoSansKannada-Regular.ttf"
)
GUJARATI = os.environ.get(
    "GUJARATI_TTF", "/usr/share/fonts/truetype/noto/NotoSansGujarati-Regular.ttf"
)
GURMUKHI = os.environ.get(
    "GURMUKHI_TTF", "/usr/share/fonts/truetype/noto/NotoSansGurmukhi-Regular.ttf"
)
ORIYA = os.environ.get(
    "ORIYA_TTF", "/usr/share/fonts/truetype/noto/NotoSansOriya-Regular.ttf"
)

LATIN = (
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    " .,;:!?'-()&"
)

# Ranges the tofu-glyph check covers; keep in sync with src/probe.ts.
SCRIPT_RANGES = [
    (0x1000, 0x109F), (0xA9E0, 0xA9FF), (0xAA60, 0xAA7F),  # Myanmar
    (0x0E00, 0x0E7F),                                      # Thai
    (0x1780, 0x17FF),                                      # Khmer
    (0x0E80, 0x0EFF),                                      # Lao
    (0x0600, 0x06FF), (0x0750, 0x077F), (0x08A0, 0x08FF),  # Arabic
    (0xFB50, 0xFDFF), (0xFE70, 0xFEFF),
    (0x0900, 0x097F), (0xA8E0, 0xA8FF),                    # Devanagari
    (0x0980, 0x09FF),                                      # Bengali
    (0x0B80, 0x0BFF),                                      # Tamil
    (0x0C00, 0x0C7F),                                      # Telugu
    (0x0D00, 0x0D7F),                                      # Malayalam
    (0x0C80, 0x0CFF),                                      # Kannada
    (0x0A80, 0x0AFF),                                      # Gujarati
    (0x0A00, 0x0A7F),                                      # Gurmukhi
    (0x0B00, 0x0B7F),                                      # Odia
    (0x0D80, 0x0DFF),                                      # Sinhala
    (0x0590, 0x05FF), (0xFB1D, 0xFB4F),                    # Hebrew
    (0x0530, 0x058F), (0xFB13, 0xFB17),                    # Armenian
    (0x10A0, 0x10FF), (0x1C90, 0x1CBF), (0x2D00, 0x2D2F),  # Georgian
    (0x0370, 0x03FF), (0x1F00, 0x1FFF),                    # Greek
    (0x0400, 0x04FF), (0x0500, 0x052F), (0x1C80, 0x1C8F),  # Cyrillic
    (0x2DE0, 0x2DFF), (0xA640, 0xA69F),
    (0x13A0, 0x13FF), (0xAB70, 0xABBF),                    # Cherokee
    (0x1800, 0x18AF),                                      # Mongolian
    (0x0F00, 0x0FFF),                                      # Tibetan
    (0x0780, 0x07BF),                                      # Thaana
    (0x0700, 0x074F), (0x0860, 0x086F),                    # Syriac
    (0x1200, 0x137F), (0x1380, 0x139F),                    # Ethiopic
    (0x2D80, 0x2DDF), (0xAB00, 0xAB2F),
]


def myanmar_text_from_fixtures() -> str:
    """All Myanmar-range characters used anywhere in the fixtures."""
    chars = set()
    for html in FIXTURES.glob("*.html"):
        for ch in html.read_text(encoding="utf-8"):
            cp = ord(ch)
            if 0x1000 <= cp <= 0x109F or 0xA9E0 <= cp <= 0xA9FF or 0xAA60 <= cp <= 0xAA7F:
                chars.add(ch)
    return "".join(sorted(chars))


def script_text_from_fixtures(ranges) -> str:
    """All characters in the given ranges used anywhere in the fixtures."""
    chars = set()
    for html in FIXTURES.glob("*.html"):
        for ch in html.read_text(encoding="utf-8"):
            if any(lo <= ord(ch) <= hi for lo, hi in ranges):
                chars.add(ch)
    return "".join(sorted(chars))


def subset_to_b64(font: TTFont, text: str, layout_features) -> str:
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = layout_features
    opts.name_IDs = []
    opts.notdef_outline = True
    opts.hinting = False
    ss = subset.Subsetter(options=opts)
    ss.populate(text=text)
    ss.subset(font)
    font.flavor = "woff2"
    buf = io.BytesIO()
    font.save(buf)
    return base64.b64encode(buf.getvalue()).decode()


def padauk_subset_b64() -> str:
    font = TTFont(PADAUK)
    text = myanmar_text_from_fixtures() + LATIN
    return subset_to_b64(
        font,
        text,
        ["abvm", "blwm", "dist", "kern", "mark", "mkmk",
         "pref", "pres", "pstf", "psts", "ccmp", "locl", "liga"],
    )


def script_subset_b64(font_path: str, ranges) -> str:
    font = TTFont(font_path)
    text = script_text_from_fixtures(ranges) + LATIN
    return subset_to_b64(
        font,
        text,
        ["abvm", "blwm", "dist", "kern", "mark", "mkmk",
         "pref", "pres", "pstf", "psts", "ccmp", "locl", "liga",
         "init", "medi", "fina", "isol", "rlig", "calt", "akhn",
         "rphf", "blwf", "half", "vatu", "cjct"],
    )


def tofu_box_b64() -> str:
    font = TTFont(DEJAVU)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = []
    opts.name_IDs = []
    opts.notdef_outline = True
    opts.hinting = False
    ss = subset.Subsetter(options=opts)
    ss.populate(text=LATIN + "□")  # U+25A1 hollow box
    ss.subset(font)
    box_glyph = font.getBestCmap()[0x25A1]
    mapping = dict(font.getBestCmap())
    for lo, hi in SCRIPT_RANGES:
        for cp in range(lo, hi + 1):
            mapping[cp] = box_glyph
    # The .notdef reference the check compares against must render
    # as the same box, as it does when no fallback font has the
    # character either.
    mapping[0xFFFF] = box_glyph
    # Rebuild the cmap: one format 12 subtable (full range, incl.
    # U+FFFF) plus the original format 4 for BMP-only consumers.
    # (Converting a format 4 table in place produces a header OTS
    # rejects.)
    from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

    fmt12 = CmapSubtable.newSubtable(12)
    fmt12.platformID = 3
    fmt12.platEncID = 10
    fmt12.language = 0
    fmt12.cmap = dict(mapping)
    tables = [fmt12]
    for table in font["cmap"].tables:
        if table.isUnicode() and table.format == 4:
            table.cmap = {cp: g for cp, g in mapping.items() if cp < 0xFFFF}
            tables.append(table)
            break
    font["cmap"].tables = tables
    font.flavor = "woff2"
    buf = io.BytesIO()
    font.save(buf)
    return base64.b64encode(buf.getvalue()).decode()


def inject(marker: str, b64: str) -> None:
    pattern = re.compile(
        r"(/\*" + re.escape(marker) + r"\*/url\(data:font/woff2;base64,)"
        r"[A-Za-z0-9+/=_]+"
    )
    for html in FIXTURES.glob("*.html"):
        text = html.read_text(encoding="utf-8")
        new, n = pattern.subn(r"\g<1>" + b64, text)
        if n:
            html.write_text(new, encoding="utf-8")
            print(f"{html.name}: injected {marker} ({len(b64)} b64 chars x{n})")


def main() -> int:
    for path, label in [(PADAUK, "Padauk"), (DEJAVU, "DejaVu Sans")]:
        if not Path(path).exists():
            print(f"missing {label} font: {path}", file=sys.stderr)
            return 1
    inject("padauk-subset", padauk_subset_b64())
    for marker, font_path, label, ranges in [
        ("thai-subset", THAI, "Noto Sans Thai", [(0x0E00, 0x0E7F)]),
        ("khmer-subset", KHMER, "Noto Sans Khmer", [(0x1780, 0x17FF)]),
        ("lao-subset", LAO, "Noto Sans Lao", [(0x0E80, 0x0EFF)]),
        ("arabic-subset", ARABIC, "Noto Sans Arabic",
         [(0x0600, 0x06FF), (0x0750, 0x077F), (0x08A0, 0x08FF),
          (0xFB50, 0xFDFF), (0xFE70, 0xFEFF)]),
        ("devanagari-subset", DEVANAGARI, "Noto Sans Devanagari",
         [(0x0900, 0x097F), (0xA8E0, 0xA8FF)]),
        ("ethiopic-subset", ETHIOPIC, "Noto Sans Ethiopic",
         [(0x1200, 0x137F), (0x1380, 0x139F), (0x2D80, 0x2DDF),
          (0xAB00, 0xAB2F)]),
        ("bengali-subset", BENGALI, "Noto Sans Bengali",
         [(0x0980, 0x09FF)]),
        ("tamil-subset", TAMIL, "Noto Sans Tamil",
         [(0x0B80, 0x0BFF)]),
        ("telugu-subset", TELUGU, "Noto Sans Telugu",
         [(0x0C00, 0x0C7F)]),
        ("malayalam-subset", MALAYALAM, "Noto Sans Malayalam",
         [(0x0D00, 0x0D7F)]),
        ("kannada-subset", KANNADA, "Noto Sans Kannada",
         [(0x0C80, 0x0CFF)]),
        ("gujarati-subset", GUJARATI, "Noto Sans Gujarati",
         [(0x0A80, 0x0AFF)]),
        ("punjabi-subset", GURMUKHI, "Noto Sans Gurmukhi",
         [(0x0A00, 0x0A7F)]),
        ("odia-subset", ORIYA, "Noto Sans Oriya",
         [(0x0B00, 0x0B7F)]),
        ("sinhala-subset", SINHALA, "Noto Sans Sinhala",
         [(0x0D80, 0x0DFF)]),
        ("hebrew-subset", HEBREW, "Noto Sans Hebrew",
         [(0x0590, 0x05FF), (0xFB1D, 0xFB4F)]),
        ("armenian-subset", ARMENIAN, "Noto Sans Armenian",
         [(0x0530, 0x058F), (0xFB13, 0xFB17)]),
        ("georgian-subset", GEORGIAN, "Noto Sans Georgian",
         [(0x10A0, 0x10FF), (0x1C90, 0x1CBF), (0x2D00, 0x2D2F)]),
        ("greek-subset", GREEK, "Noto Sans (Greek)",
         [(0x0370, 0x03FF), (0x1F00, 0x1FFF)]),
        ("cyrillic-subset", CYRILLIC, "Noto Sans (Cyrillic)",
         [(0x0400, 0x04FF), (0x0500, 0x052F), (0x1C80, 0x1C8F),
          (0x2DE0, 0x2DFF), (0xA640, 0xA69F)]),
        ("cherokee-subset", CHEROKEE, "Noto Sans Cherokee",
         [(0x13A0, 0x13FF), (0xAB70, 0xABBF)]),
        ("mongolian-subset", MONGOLIAN, "Noto Sans Mongolian",
         [(0x1800, 0x18AF)]),
        ("tibetan-subset", TIBETAN, "Noto Serif Tibetan",
         [(0x0F00, 0x0FFF)]),
        ("thaana-subset", THAANA, "Noto Sans Thaana",
         [(0x0780, 0x07BF)]),
        ("syriac-subset", SYRIAC, "Noto Sans Syriac",
         [(0x0700, 0x074F), (0x0860, 0x086F)]),
    ]:
        if Path(font_path).exists():
            inject(marker, script_subset_b64(font_path, ranges))
        else:
            print(f"warning: missing {label} font: {font_path} "
                  f"(skipping {marker})", file=sys.stderr)
    inject("tofu-box", tofu_box_b64())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
