export interface ImageCompressOptions {
  maxDimension?: number;
  quality?: number;
}

const COMPRESSIBLE_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export function isCompressibleImage(file: Pick<File, "type" | "name">): boolean {
  const mime = file.type.toLowerCase().trim();
  if (COMPRESSIBLE_IMAGE_MIMES.has(mime)) {
    return true;
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

export function buildWebpFileName(originalName: string): string {
  const trimmed = originalName.trim() || "image";
  if (/\.webp$/i.test(trimmed)) {
    return trimmed;
  }
  const replaced = trimmed.replace(/\.(jpe?g|png)$/i, ".webp");
  return replaced === trimmed ? `${trimmed}.webp` : replaced;
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function loadImageSource(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Không thể đọc tệp ảnh để nén."));
    };
    img.src = objectUrl;
  });
}

function canvasToWebpBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/webp", quality);
  });
}

/**
 * Nén ảnh phía client sang định dạng .webp trước khi upload lên Supabase Private Storage.
 * Nếu tệp không phải ảnh (PDF/DOCX) hoặc trình duyệt không hỗ trợ canvas, trả về nguyên tệp gốc.
 */
export async function compressImageToWebp(
  file: File,
  options: ImageCompressOptions = {},
): Promise<File> {
  if (!isCompressibleImage(file)) {
    return file;
  }

  if (typeof document === "undefined") {
    return file;
  }

  const maxDimension = options.maxDimension ?? 2048;
  const quality = options.quality ?? 0.82;

  const loaded = await loadImageSource(file);
  try {
    const { width, height } = computeScaledDimensions(
      loaded.width,
      loaded.height,
      maxDimension,
    );

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(loaded.source, 0, 0, width, height);

    const blob = await canvasToWebpBlob(canvas, quality);
    if (!blob || blob.type !== "image/webp") {
      return file;
    }

    if (file.type === "image/webp" && blob.size >= file.size) {
      return file;
    }

    return new File([blob], buildWebpFileName(file.name), {
      type: "image/webp",
      lastModified: Date.now(),
    });
  } finally {
    loaded.cleanup();
  }
}
