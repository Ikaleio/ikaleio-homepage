# /// script
# dependencies = ["numpy", "opencv-python-headless", "pillow"]
# ///
"""Splits a hero picture into what moves and what holds still.

Usage: uv run scripts/hero-layers.py <wide|tall> <figure matte>

Make the matte with BiRefNet, because other models miss the ribbons:
uvx --with onnxruntime --from "rembg[cli]" rembg i -m birefnet-general -om in.png matte.png

Writes public/images/hero-<name>-mask.webp (red: still part of the figure, green: window panes,
blue: hair, ribbons and ears) and hero-<name>-still.webp, the picture without the moving parts and
without the ahoge, which the page draws itself.
"""

import sys

import cv2
import numpy as np
from PIL import Image

# Traced by hand, in pixels of each picture. `head` is a center and the radius within which hair
# holds still. Skin right of and below `neck` holds still too.
PLATES = {
    "wide": {
        "panes": [
            [(0, 0), (1012, 0), (1012, 942), (869, 966), (0, 1114)],
            [(1734, 424), (1800, 460), (1800, 690), (1734, 690)],
            [(1869, 500), (1908, 522), (1908, 690), (1869, 690)],
        ],
        "hair": [
            [(925, 402), (982, 402), (1010, 440), (1060, 560), (1110, 640), (1150, 700), (1200,
             760), (1205, 785), (1110, 786), (1050, 784), (1000, 790), (925, 805), (835, 700), (835,
             500)],
            [(1440, 560), (1500, 530), (1540, 512), (1600, 500), (1668, 503), (1720, 480), (1960,
             735), (1870, 900), (1790, 892), (1748, 900), (1640, 845), (1556, 814), (1455, 800),
             (1440, 764), (1452, 700), (1456, 612)],
        ],
        "ears": [
            [(1062, 250), (1000, 228), (870, 205), (860, 250), (915, 360), (965, 404), (985, 394),
             (1015, 330)],
            [(1374, 206), (1378, 194), (1400, 178), (1418, 163), (1470, 120), (1520, 84), (1548,
             84), (1546, 225), (1532, 238), (1531, 262), (1528, 274), (1521, 274), (1504, 263),
             (1488, 259), (1482, 303), (1461, 277), (1439, 251), (1412, 218)],
        ],
        "ahoge": [
            [(1060, 200), (1070, 206), (1091, 188), (1126, 165), (1162, 149), (1198, 143), (1214,
             146), (1221, 158), (1236, 143), (1250, 134), (1250, 95), (1180, 95), (1120, 110),
             (1075, 150)],
        ],
        "head": (1290, 400, 330),
        "neck": (1430, 560),
    },
    "tall": {
        "panes": [
            [(165, 0), (0, 0), (0, 1877), (267, 1817), (267, 1274), (346, 760), (346, 149)],
        ],
        "hair": [
            [(153, 1020), (216, 1019), (247, 1060), (305, 1191), (362, 1277), (407, 1343), (464,
             1407), (470, 1435), (365, 1438), (299, 1437), (244, 1445), (162, 1463), (61, 1350),
             (56, 1130)],
            [(723, 1182), (788, 1147), (832, 1127), (898, 1112), (972, 1114), (1029, 1087), (1299,
             1362), (1204, 1546), (1116, 1539), (1070, 1549), (950, 1491), (856, 1458), (745, 1445),
             (728, 1406), (739, 1335), (742, 1239)],
        ],
        "ears": [
            [(300, 850), (231, 827), (88, 805), (78, 854), (141, 974), (197, 1021), (219, 1010),
             (250, 939)],
            [(642, 794), (646, 781), (670, 763), (690, 746), (746, 697), (800, 656), (831, 656),
             (832, 811), (817, 825), (816, 852), (813, 865), (805, 865), (786, 854), (769, 850),
             (763, 898), (739, 870), (715, 842), (684, 806)],
        ],
        "ahoge": [
            [(296, 800), (318, 796), (344, 778), (392, 752), (438, 740), (457, 742), (469, 756),
             (484, 736), (500, 726), (500, 690), (420, 690), (350, 710), (310, 750)],
        ],
        "head": (554, 1009, 363),
        "neck": (712, 1182),
    },
}


def fill(shape, polygons):
    mask = np.zeros(shape, np.uint8)
    for polygon in polygons:
        cv2.fillPoly(mask, [np.array(polygon, np.int32)], 255)
    return mask


name, matte_path = sys.argv[1:]
plate = PLATES[name]
picture = np.asarray(Image.open(f"public/images/hero-{name}.webp").convert("RGB"))
height, width = shape = picture.shape[:2]
matte = Image.open(matte_path).convert("L").resize((width, height), Image.LANCZOS)
figure = np.asarray(matte).astype(np.float32) / 255

# Erase the ahoge. The wall behind it is made of upright planks, so mirror them down over it.
ahoge = fill(shape, plate["ahoge"]) > 0
rows, columns = np.nonzero(ahoge)
behind = picture.copy()
behind[rows, columns] = picture[np.maximum(2 * rows.min() - rows, 0), columns]
figure[ahoge] = 0

# What moves: the traced hair outside the head, the ears, and no skin.
y, x = np.mgrid[:height, :width]
center_x, center_y, radius = plate["head"]
moving = fill(shape, plate["hair"])
moving[np.hypot(x - center_x, y - center_y) < radius - 12] = 0
moving |= fill(shape, plate["ears"])
soft = cv2.GaussianBlur(picture.astype(np.float32), (0, 0), 2)
red, blue = soft[..., 0], soft[..., 2]
neck_x, neck_y = plate["neck"]
skin = (red - blue > 22) & (red > 170) & (x > neck_x) & (y > neck_y)
moving[cv2.morphologyEx(skin.astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)) > 0] = 0
moving = cv2.GaussianBlur(moving, (0, 0), 1.5).astype(np.float32) / 255
loose = figure * moving
held = figure * (1 - moving)

# Paint what lies behind the moving parts from its surroundings, at half size.
half = lambda image: cv2.resize(image, (width // 2, height // 2), interpolation=cv2.INTER_AREA)
held = half(held)
hole = cv2.dilate((half(loose) > 0.04).astype(np.uint8), np.ones((7, 7)))
hole[held > 0.9] = 0
still = cv2.inpaint(half(behind), hole, 6, cv2.INPAINT_TELEA)
held = (held * 255).round().astype(np.uint8)
painted = cv2.inpaint(held, hole, 6, cv2.INPAINT_TELEA)
held = np.where(hole > 0, np.where(painted > 127, 255, 0), held).astype(np.uint8)
held = cv2.GaussianBlur(held, (0, 0), 0.8)

size = matte.copy()
size.thumbnail((1000, 1000))
channels = (held, fill(shape, plate["panes"]), (loose * 255).round().astype(np.uint8))
mask = [Image.fromarray(channel).resize(size.size, Image.LANCZOS) for channel in channels]
Image.merge("RGB", mask).save(f"public/images/hero-{name}-mask.webp", lossless=True)
Image.fromarray(still).save(f"public/images/hero-{name}-still.webp", quality=88, method=6)
