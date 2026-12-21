from PIL import Image, ImageDraw
import math

def gradient(size, c1, c2):
    img = Image.new("RGB", (size, size), c1)
    d = ImageDraw.Draw(img)
    for i in range(size * 2):
        t = i / (size * 2 - 1)
        r = int(c1[0] + (c2[0] - c1[0]) * t)
        g = int(c1[1] + (c2[1] - c1[1]) * t)
        b = int(c1[2] + (c2[2] - c1[2]) * t)
        d.line([(i, 0), (0, i)], fill=(r, g, b))
    return img

def draw_mark(img, scale=1.0, color=(255, 255, 255)):
    size = img.size[0]
    d = ImageDraw.Draw(img)
    cx = cy = size / 2
    r0 = size * 0.105 * scale
    d.ellipse([cx - r0, cy - r0, cx + r0, cy + r0], fill=color)
    ray_in = size * 0.185 * scale
    ray_out = size * 0.30 * scale
    w = max(2, int(size * 0.035 * scale))
    for k in range(8):
        a = math.radians(k * 45)
        x1, y1 = cx + ray_in * math.cos(a), cy + ray_in * math.sin(a)
        x2, y2 = cx + ray_out * math.cos(a), cy + ray_out * math.sin(a)
        d.line([x1, y1, x2, y2], fill=color, width=w)
        for (x, y) in ((x1, y1), (x2, y2)):
            d.ellipse([x - w/2, y - w/2, x + w/2, y + w/2], fill=color)

def rounded(img, radius_ratio=0.22):
    size = img.size[0]
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out

C1 = (139, 123, 255)
C2 = (91, 87, 209)

for size, name in ((192, "icon-192.png"), (512, "icon-512.png")):
    base = gradient(size, C1, C2)
    draw_mark(base, 0.92)
    rounded(base).save(name)

size = 512
base = gradient(size, C1, C2)
draw_mark(base, 0.78)
base.convert("RGBA").save("icon-maskable-512.png")

size = 180
base = gradient(size, C1, C2)
draw_mark(base, 0.9)
base.convert("RGBA").save("apple-touch-icon.png")

size = 32
base = gradient(size, C1, C2)
draw_mark(base, 1.0)
rounded(base, 0.22).save("favicon-32.png")
print("icons done")
