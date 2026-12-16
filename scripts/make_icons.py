"""アイコン生成: インディゴの角丸の上に、重なった2枚のタブとチェックマーク。

python3 scripts/make_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
BG = (79, 70, 229, 255)  # indigo-600
WHITE = (255, 255, 255, 255)
FADED = (255, 255, 255, 120)
S = 1024  # 高解像度で描いて縮小する


def draw() -> Image.Image:
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=220, fill=BG)
    # 後ろのタブ（重複＝薄く）
    d.rounded_rectangle([300, 190, 840, 610], radius=70, outline=FADED, width=56)
    # 手前のタブ
    d.rounded_rectangle([180, 380, 720, 830], radius=70, fill=WHITE)
    # チェックマーク（1つだけ開いている＝OK）
    d.line([(300, 610), (410, 720), (610, 500)], fill=BG, width=78, joint="curve")
    for x, y in [(300, 610), (610, 500)]:
        d.ellipse([x - 39, y - 39, x + 39, y + 39], fill=BG)
    return img


def main() -> None:
    OUT.mkdir(exist_ok=True)
    big = draw()
    for size in (16, 48, 128):
        big.resize((size, size), Image.LANCZOS).save(OUT / f"icon{size}.png")


if __name__ == "__main__":
    main()
