/**
 * Client-Side Image Compressor for Telunas Mobile & PWA
 * Reduces camera photos (5-12 MB) to ~200-400 KB before saving to IndexedDB or uploading,
 * and generates a lightweight thumbnail data URL (~5 KB) for outbox previews.
 */

const EXTENSION_BY_MIME = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
};

function createThumbnailDataUrl(sourceCanvas, width, height, maxSize, quality, mimeType) {
    try {
        if (!width || !height) return null;
        let thumbW = width;
        let thumbH = height;
        if (width > maxSize || height > maxSize) {
            if (width >= height) {
                thumbH = Math.max(1, Math.round((height * maxSize) / width));
                thumbW = maxSize;
            } else {
                thumbW = Math.max(1, Math.round((width * maxSize) / height));
                thumbH = maxSize;
            }
        }
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = thumbW;
        thumbCanvas.height = thumbH;
        const thumbCtx = thumbCanvas.getContext('2d');
        if (!thumbCtx) return null;

        if (mimeType === 'image/jpeg') {
            thumbCtx.fillStyle = '#ffffff';
            thumbCtx.fillRect(0, 0, thumbW, thumbH);
        }
        thumbCtx.imageSmoothingEnabled = true;
        thumbCtx.imageSmoothingQuality = 'medium';
        thumbCtx.drawImage(sourceCanvas, 0, 0, thumbW, thumbH);
        return thumbCanvas.toDataURL(mimeType, quality);
    } catch (err) {
        console.warn('[ImageCompressor] Thumbnail generation failed:', err);
        return null;
    }
}

export async function compressImage(file, options = {}) {
    const {
        maxWidth = 1600,
        maxHeight = 1600,
        quality = 0.75,
        mimeType = 'image/jpeg',
        thumbnailMaxSize = 160,
        thumbnailQuality = 0.65,
    } = options;

    const fileType = typeof file?.type === 'string' ? file.type.toLowerCase() : '';
    const fileName = typeof file?.name === 'string' ? file.name.toLowerCase() : '';
    const looksLikeImage =
        fileType.startsWith('image/') ||
        (fileType === '' && /\.(jpe?g|png|gif|webp|bmp|avif|heic|heif)$/i.test(fileName));

    if (!file || !looksLikeImage) {
        return {
            file,
            blob: file,
            dataUrl: null,
            thumbnailDataUrl: null,
            originalSize: file ? file.size : 0,
            compressedSize: file ? file.size : 0,
            wasCompressed: false,
        };
    }

    const originalSize = file.size || 0;
    const targetExt = EXTENSION_BY_MIME[mimeType] || 'jpg';

    return new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();

        const revokeObjectUrl = () => {
            try {
                URL.revokeObjectURL(objectUrl);
            } catch {
                // Ignore if already revoked
            }
        };

        img.onload = () => {
            revokeObjectUrl();

            let width = img.naturalWidth || img.width;
            let height = img.naturalHeight || img.height;

            if (width > 0 && height > 0 && (width > maxWidth || height > maxHeight)) {
                if (width / height > maxWidth / maxHeight) {
                    height = Math.max(1, Math.round((height * maxWidth) / width));
                    width = maxWidth;
                } else {
                    width = Math.max(1, Math.round((width * maxHeight) / height));
                    height = maxHeight;
                }
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;

            const ctx = canvas.getContext('2d');
            if (!ctx) {
                console.warn('[ImageCompressor] Canvas 2D context unavailable, using original file.');
                resolve({
                    file,
                    blob: file,
                    dataUrl: null,
                    thumbnailDataUrl: null,
                    originalSize,
                    compressedSize: originalSize,
                    wasCompressed: false,
                });
                return;
            }

            // Fill background white before drawing transparent PNG/WebP onto JPEG canvas
            if (mimeType === 'image/jpeg') {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, width, height);
            }

            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, width, height);

            canvas.toBlob(
                (blob) => {
                    const thumbnailDataUrl = createThumbnailDataUrl(
                        canvas,
                        width,
                        height,
                        thumbnailMaxSize,
                        thumbnailQuality,
                        mimeType
                    );

                    if (!blob) {
                        console.warn('[ImageCompressor] toBlob conversion failed, using original file.');
                        resolve({
                            file,
                            blob: file,
                            dataUrl: thumbnailDataUrl,
                            thumbnailDataUrl,
                            originalSize,
                            compressedSize: originalSize,
                            wasCompressed: false,
                        });
                        return;
                    }

                    const originalName = file.name || `photo.${targetExt}`;
                    const dotIndex = originalName.lastIndexOf('.');
                    const baseName = dotIndex !== -1 ? originalName.substring(0, dotIndex) : originalName;
                    const compressedFileName = `${baseName}.${targetExt}`;

                    const compressedFile = new File([blob], compressedFileName, {
                        type: mimeType,
                        lastModified: Date.now(),
                    });

                    resolve({
                        file: compressedFile,
                        blob,
                        dataUrl: thumbnailDataUrl,
                        thumbnailDataUrl,
                        originalSize,
                        compressedSize: blob.size,
                        wasCompressed: true,
                    });
                },
                mimeType,
                quality
            );
        };

        img.onerror = (err) => {
            revokeObjectUrl();
            console.error('[ImageCompressor] Image loading failed:', err);
            reject(new Error(`Gagal memuat gambar untuk kompresi: ${err?.message || 'Format tidak valid'}`));
        };

        img.src = objectUrl;
    });
}

