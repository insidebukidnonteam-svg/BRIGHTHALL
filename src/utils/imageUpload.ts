/**
 * Browser-side image resizing helper to turn uploaded profile photos into
 * lightweight JPEG/WebP data URLs suitable for real-time syncing & persistence.
 */
export async function readAndResizeAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a PNG, JPG, or WebP image file.');
  }
  if (file.type === 'image/svg+xml') {
    throw new Error('SVG files are not supported for profile pictures. Use PNG, JPG, or WebP.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Image file must be smaller than 8 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxSize = 256;
      const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
      const targetW = Math.max(1, Math.round((img.width || maxSize) * scale));
      const targetH = Math.max(1, Math.round((img.height || maxSize) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Browser canvas is unavailable to process image.'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const output = canvas.toDataURL('image/jpeg', 0.85);
      resolve(output);
    };
    img.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
    img.src = rawDataUrl;
  });
}
