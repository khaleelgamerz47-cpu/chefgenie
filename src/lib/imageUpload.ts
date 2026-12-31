const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i;

export function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  if (IMAGE_EXT_RE.test(file.name)) return true;
  return false;
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected photo.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed.'));
    img.src = src;
  });
}

/**
 * Resizes and compresses mobile camera images to standard JPEG <= ~1.5 MB
 * so phone photos (5-15 MB) upload quickly and stay well under Vercel's 4.5 MB limit.
 */
export async function prepareUploadImage(
  originalFile: File,
  maxDimension = 1600
): Promise<{ file: File; previewUrl: string }> {
  const objectUrl = URL.createObjectURL(originalFile);

  try {
    let width = 0;
    let height = 0;
    let drawSource: CanvasImageSource | null = null;
    let bitmap: ImageBitmap | null = null;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(originalFile);
        width = bitmap.width;
        height = bitmap.height;
        drawSource = bitmap;
      } catch {
        bitmap = null;
      }
    }

    if (!drawSource) {
      const img = await loadImageElement(objectUrl);
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (width > 0 && height > 0) {
      const needsResize = width > maxDimension || height > maxDimension || originalFile.size > 1_200_000;
      if (needsResize || originalFile.type !== 'image/jpeg') {
        const scale = Math.min(1, maxDimension / Math.max(width, height));
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');

        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(drawSource, 0, 0, targetW, targetH);
          if (bitmap) bitmap.close();

          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', 0.84)
          );

          if (blob && blob.size > 0) {
            URL.revokeObjectURL(objectUrl);
            const safeBase = originalFile.name.replace(/\.[^/.]+$/, '') || 'dish-photo';
            const compressed = new File([blob], `${safeBase}.jpg`, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            return {
              file: compressed,
              previewUrl: URL.createObjectURL(compressed),
            };
          }
        }
      }
    }

    if (bitmap) bitmap.close();
    return { file: originalFile, previewUrl: objectUrl };
  } catch {
    // Fallback for formats the browser cannot canvas-decode (e.g. HEIC on some Android builds)
    try {
      const fallbackUrl = await readAsDataUrl(originalFile);
      URL.revokeObjectURL(objectUrl);
      if (fallbackUrl.startsWith('data:')) {
        return { file: originalFile, previewUrl: fallbackUrl };
      }
    } catch {
      // keep objectUrl
    }
    return { file: originalFile, previewUrl: objectUrl };
  }
}
