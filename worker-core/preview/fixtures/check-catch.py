import io
import sys

from PIL import Image

with Image.open(io.BytesIO(sys.stdin.buffer.read())) as image:
    assert image.format == "JPEG" and image.size == (168, 900)
    # Check the chroma of actual rendered Fruit, Banana and Droplet centers.
    r, g, b = image.getpixel((33, 880))
    assert r > g + 45 and b > g + 15
    r, g, b = image.getpixel((34, 844))
    assert r > b + 50 and g > b + 40
    r, g, b = image.getpixel((62, 737))
    assert b > r + 45 and g > r + 30
print("independent JPEG decode checked fruit, banana and droplet positions")
