# Flow: turn the two markdown manuals into HTML, add Samantha beside the named headings and the contents, render
# the PDF with WeasyPrint.
# Works with: docs/USER-MANUAL.md, docs/TRAINING.md, docs/manual/samantha.json, docs/manual/style.css.
"""Builds docs/DreamSuite-User-and-Training-Manual.pdf from docs/USER-MANUAL.md and docs/TRAINING.md.

One source: the two Markdown files are the manual and the course; this script only lays them out, with a cover, a
contents page and page numbers. Needs Python 3 with `markdown`, `pymdown-extensions` and `weasyprint` (pip install markdown pymdown-extensions weasyprint).

    python docs/manual/build.py
"""
import datetime
import pathlib
import json
import re

import markdown
from weasyprint import HTML

HERE = pathlib.Path(__file__).resolve().parent
DOCS = HERE.parent
ROOT = DOCS.parent
OUT = DOCS / "DreamSuite-User-and-Training-Manual.pdf"
PARTS = [("Part 1", "User's Manual", DOCS / "USER-MANUAL.md"), ("Part 2", "Training Course", DOCS / "TRAINING.md")]


# Turns one markdown manual into HTML with heading ids.
def body(md_path, part_id):
    text = md_path.read_text(encoding="utf-8")
    text = re.sub(r"^# .*\n", "", text, count=1)  # the part title comes from the part page
    text = text.replace("](manual/img/", "](img/")
    # Links to the other Markdown file point inside this PDF instead.
    text = text.replace("](USER-MANUAL.md)", "](#part-1)").replace("](TRAINING.md)", "](#part-2)")
    html = markdown.markdown(text, extensions=["tables", "pymdownx.superfences", "toc"], extension_configs={"toc": {"slugify": lambda v, s: part_id + "-" + re.sub(r"[^a-z0-9]+", "-", v.lower()).strip("-")}})
    # An image alone in a paragraph becomes a figure with its caption.
    html = re.sub(r'<p><img alt="([^"]*)" src="([^"]*)" ?/?></p>', r'<figure><img src="\2" alt="\1"><figcaption>\1</figcaption></figure>', html)
    return says(html)


SPOTS = json.loads((HERE / "samantha.json").read_text(encoding="utf-8"))["spots"]


# Adds Samantha beside the headings samantha.json names.
def says(html):
    """Samantha presents beside the headings samantha.json names; a heading it names that is missing stops the build."""
    for spot in SPOTS:
        tag = re.search(r'<h2 id="%s">.*?</h2>' % re.escape(spot["after"]), html)
        if not tag:
            if spot["after"].startswith(("p1-", "p2-")) and f'id="{spot["after"][:2]}' in html:
                raise SystemExit(f"samantha.json names a heading that is not there: {spot['after']}")
            continue
        aside = (f'<aside class="sam-says"><span class="sam-box"><span class="sam-bubble"><b>Samantha</b>{spot["line"]}</span>'
                 f'<img src="img/samantha-{spot["pose"]}.png" alt=""></span></aside>')
        # She stands beside text, never beside a screenshot or table: a full-width figure cannot sit next to her and
        # would be pushed down, leaving a gap. So she goes in front of the section's first plain paragraph or list.
        nxt = re.search(r'<h[12] ', html[tag.end():])
        end = tag.end() + (nxt.start() if nxt else len(html) - tag.end())
        spot_at = re.search(r'<(p|ol|ul)>', html[tag.end():end])
        at = tag.end() + spot_at.start() if spot_at else tag.end()
        html = html[:at] + aside + html[at:]
    return html


# Builds the contents page from every part's headings.
def contents(html_parts):
    rows = []
    for (num, title, _), (pid, html) in zip(PARTS, html_parts):
        rows.append(f'<li class="toc-part"><a href="#{pid}">{num}: {title}</a></li>')
        for m in re.finditer(r'<h2 id="([^"]+)">(.*?)</h2>', html):
            rows.append(f'<li><a href="#{m.group(1)}">{m.group(2)}</a></li>')
    return "<ol class=\"toc\">" + "".join(rows) + "</ol>"


# Builds the whole PDF manual from both parts.
def main():
    version = (ROOT / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8")
    m = re.search(r'"version"\s*:\s*"([^"]+)"', version)
    ver = m.group(1) if m else "0.1"
    html_parts = [(f"part-{i + 1}", body(p, f"p{i + 1}")) for i, (_, _, p) in enumerate(PARTS)]
    css = (HERE / "manual.css").read_text(encoding="utf-8")
    today = datetime.date.today().strftime("%B %Y")
    sections = "".join(
        f'<section class="part" id="{pid}"><div class="part-head"><p class="part-num">{num}</p><h1>{title}</h1></div>{html}</section>'
        for (num, title, _), (pid, html) in zip(PARTS, html_parts)
    )
    doc = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>DreamSuite Harness Studio: User and Training Manual</title><style>{css}</style></head><body>
<section class="cover">
  <img class="cover-art" src="img/cover-aurora.jpg" alt="">
  <div class="cover-veil"></div>
  <div class="cover-stars"></div>
  <div class="cover-top">
    <img class="cover-mark" src="../../ui/mark.svg" alt="">
    <p class="cover-kicker">Open source &middot; Apache 2.0</p>
  </div>
  <div class="cover-words">
    <h1>DreamSuite<br><span>Harness Studio</span></h1>
    <p class="cover-sub">User's Manual and Training Course</p>
    <ul class="cover-parts">
      <li><b>Part 1</b> User's Manual</li>
      <li><b>Part 2</b> Training Course</li>
      <li><b>Samples</b> hello-harness &middot; notes-api</li>
    </ul>
  </div>
  <div class="cover-strip">
    <img src="img/cover-dusk.jpg" alt=""><img src="img/cover-dawn.jpg" alt=""><img src="img/cover-sea.jpg" alt=""><img src="img/cover-night.jpg" alt="">
  </div>
  <img class="cover-guide" src="img/samantha.png" alt="">
  <p class="cover-meta">Version {ver} (Phase 1 preview) &middot; {today}</p>
</section>
<section class="contents"><h2>Contents</h2>{contents(html_parts)}</section>
{sections}
</body></html>"""
    HTML(string=doc, base_url=str(HERE) + "/").write_pdf(OUT)
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
