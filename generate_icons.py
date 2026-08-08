"""
Generate placeholder PWA icons for Krishify.
Run this script once: python generate_icons.py
Requires: pip install Pillow
"""

from PIL import Image, ImageDraw, ImageFont
import os

SIZES = [72, 96, 128, 144, 152, 192, 384, 512]
OUTPUT_DIR = "icons"

BG_COLOR = (18, 18, 18)        # #121212
ACCENT   = (29, 185, 84)       # #1DB954
GLOW     = (29, 185, 84, 80)   # translucent green


def draw_k_logo(draw, size):
    """Draw the stylized K + soundwave logo"""
    pad = size * 0.2
    mid_x = size / 2
    mid_y = size / 2

    stroke = max(2, size // 20)

    # Vertical bar of K
    x0 = pad
    draw.line([(x0, pad), (x0, size - pad)], fill=ACCENT, width=stroke)

    # Upper diagonal of K
    draw.line([(x0, mid_y), (size - pad, pad)], fill=ACCENT, width=stroke)

    # Lower diagonal of K
    draw.line([(x0, mid_y), (size - pad, size - pad)], fill=ACCENT, width=stroke)

    # Sound wave dots (to the right of K)
    dot_r = max(2, size // 30)
    dot_x = size - pad * 0.6
    spacing = size * 0.1
    dot_positions = [mid_y - spacing, mid_y, mid_y + spacing]
    alphas = [0.9, 0.7, 0.5]

    for i, (dy, alpha) in enumerate(zip(dot_positions, alphas)):
        color = tuple(int(c * alpha) for c in ACCENT) + (255,)
        draw.ellipse(
            [(dot_x - dot_r, dy - dot_r), (dot_x + dot_r, dy + dot_r)],
            fill=ACCENT
        )


def generate_icon(size: int, path: str):
    img = Image.new("RGBA", (size, size), BG_COLOR + (255,))
    draw = ImageDraw.Draw(img)

    # Rounded rectangle background (simulate, since PIL doesn't have native rounded rect for PNG)
    radius = size // 5
    # Draw rounded rect manually
    draw.rounded_rectangle([(0, 0), (size, size)], radius=radius, fill=BG_COLOR + (255,))

    # Subtle green bg tint
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ov_draw = ImageDraw.Draw(overlay)
    ov_draw.rounded_rectangle([(0, 0), (size, size)], radius=radius, fill=GLOW)
    img = Image.alpha_composite(img, overlay)

    draw = ImageDraw.Draw(img)
    draw_k_logo(draw, size)

    # Save as PNG
    img.save(path, "PNG")
    print(f"  ✓ icon-{size}.png")


def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    print(f"Generating {len(SIZES)} Krishify PWA icons...")

    for size in SIZES:
        path = os.path.join(OUTPUT_DIR, f"icon-{size}.png")
        generate_icon(size, path)

    print(f"\n✅ All icons generated in ./{OUTPUT_DIR}/")
    print("These icons are referenced in manifest.json")


if __name__ == "__main__":
    main()
