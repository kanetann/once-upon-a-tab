"""PRIVACY.md から公開用の docs/privacy.html を生成する。

python3 scripts/build_privacy_html.py
"""
import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    out = []
    for line in (ROOT / "PRIVACY.md").read_text().splitlines():
        if line.startswith("# "):
            out.append(f"<h1>{html.escape(line[2:])}</h1>")
        elif line.startswith("## "):
            out.append(f"<h2>{html.escape(line[3:])}</h2>")
        elif line.startswith("- "):
            out.append(f"<li>{html.escape(line[2:])}</li>")
        elif line.strip() == "---":
            out.append("<hr>")
        elif line.strip():
            out.append(f"<p>{html.escape(line)}</p>")
    body = "\n".join(out)
    body = re.sub(r"((?:<li>.*</li>\n?)+)", lambda m: "<ul>\n" + m.group(1) + "</ul>\n", body)
    body = re.sub(r"`([^`]+)`", r"<code>\1</code>", body)
    (ROOT / "docs").mkdir(exist_ok=True)
    (ROOT / "docs/privacy.html").write_text(f"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy Policy - Once Upon a Tab</title>
<style>
body{{max-width:720px;margin:40px auto;padding:0 20px;font:16px/1.8 system-ui,-apple-system,"Hiragino Sans",sans-serif;color:#18181b}}
h1{{font-size:24px;margin-top:40px}}h2{{font-size:18px;margin-top:28px}}hr{{margin:48px 0;border:0;border-top:1px solid #e5e7eb}}
code{{background:#f4f4f5;padding:1px 5px;border-radius:4px}}
</style>
</head>
<body>
{body}
</body>
</html>
""")


if __name__ == "__main__":
    main()
