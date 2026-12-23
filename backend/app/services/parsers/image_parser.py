from __future__ import annotations

import io
from dataclasses import dataclass

from PIL import Image, ImageOps


@dataclass(frozen=True)
class NormalizedImage:
    """Ảnh đã được chuẩn hóa kích thước, hướng xoay EXIF và nén dung lượng."""

    data: bytes
    mime_type: str
    width: int
    height: int


def normalize_image_bytes(
    data: bytes,
    *,
    max_dimension: int = 2048,
    output_format: str = "WEBP",
    quality: int = 85,
) -> NormalizedImage:
    """Chuẩn hóa kích thước và nén ảnh bằng Pillow trước khi gửi sang Gemini."""
    fmt = output_format.upper()
    if fmt not in ("WEBP", "PNG", "JPEG"):
        raise ValueError(f"Unsupported output_format: {output_format}")

    with Image.open(io.BytesIO(data)) as raw_image:
        image = ImageOps.exif_transpose(raw_image)

        if image.mode in ("RGBA", "LA", "P"):
            rgba = image.convert("RGBA")
            background = Image.new("RGB", rgba.size, (255, 255, 255))
            background.paste(rgba, mask=rgba.split()[-1])
            image = background
        elif image.mode != "RGB":
            image = image.convert("RGB")

        width, height = image.size
        if max(width, height) > max_dimension:
            image.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)
            width, height = image.size

        buffer = io.BytesIO()
        if fmt == "PNG":
            image.save(buffer, format="PNG", optimize=True)
            mime_type = "image/png"
        elif fmt == "JPEG":
            image.save(buffer, format="JPEG", quality=quality, optimize=True)
            mime_type = "image/jpeg"
        else:
            image.save(buffer, format="WEBP", quality=quality, method=4)
            mime_type = "image/webp"

        return NormalizedImage(
            data=buffer.getvalue(),
            mime_type=mime_type,
            width=width,
            height=height,
        )
