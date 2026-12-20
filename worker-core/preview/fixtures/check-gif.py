import io
import sys

from PIL import Image

WHITE = (243, 246, 255)
DARK = (12, 16, 32)
SPINNER = (211, 185, 255)

with Image.open(io.BytesIO(sys.stdin.buffer.read())) as image:
    assert image.size == (320, 240)
    assert image.n_frames == 201
    for index in range(image.n_frames):
        image.seek(index)
        image.load()
        assert image.info["duration"] == 50
        canvas = image.convert("RGB")
        if index == 0:
            assert canvas.getpixel((64, 64)) != DARK  # Circle center at 1000 ms.
        elif index in (10, 20):
            assert canvas.getpixel((82, 74)) == WHITE  # Slider start and return.
        elif index == 15:
            assert canvas.getpixel((132, 74)) == WHITE  # Slider turnaround.
        elif index == 70:
            assert canvas.getpixel((215, 120)) == SPINNER  # Spinner rim at 4500 ms.

print("decoded 201 indexed 320x240 frames at 50 ms; circle, slider and spinner checkpoints passed")
