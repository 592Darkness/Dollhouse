import { getSupabaseClient } from '../services/supabaseClient';
import { uploadSoulAsset } from '../services/supabaseStorageService';

export const MAX_LOCAL_PORTRAIT_DIM = 900;
export const LOCAL_PORTRAIT_QUALITY = 0.86;
export const MAX_PORTRAIT_FILE_BYTES = 15 * 1024 * 1024;

const ALLOWED_PORTRAIT_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const ALLOWED_PORTRAIT_EXT = /\.(png|jpe?g|webp)$/i;

export interface PortraitUploadResult {
  url: string;
  storage: 'supabase' | 'local';
  width?: number;
  height?: number;
}

export function isSupportedPortraitFile(file: Pick<File, 'type' | 'name' | 'size'>): {
  valid: boolean;
  reason?: string;
} {
  if (!file) {
    return { valid: false, reason: 'No image file selected.' };
  }
  const mimeOk = file.type ? ALLOWED_PORTRAIT_MIME.has(file.type.toLowerCase()) : false;
  const extOk = file.name ? ALLOWED_PORTRAIT_EXT.test(file.name) : false;
  if (!mimeOk && !extOk) {
    return {
      valid: false,
      reason: 'Please choose a .png, .jpg, or .webp portrait image.',
    };
  }
  if (typeof file.size === 'number' && file.size > MAX_PORTRAIT_FILE_BYTES) {
    return {
      valid: false,
      reason: 'Portrait image must be under 15 MB.',
    };
  }
  return { valid: true };
}

export function computeScaledDimensions(
  srcWidth: number,
  srcHeight: number,
  maxEdge = MAX_LOCAL_PORTRAIT_DIM
): { width: number; height: number } {
  if (!srcWidth || !srcHeight || srcWidth <= 0 || srcHeight <= 0) {
    return { width: maxEdge, height: maxEdge };
  }
  const longest = Math.max(srcWidth, srcHeight);
  if (longest <= maxEdge) {
    return { width: Math.round(srcWidth), height: Math.round(srcHeight) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(srcWidth * scale)),
    height: Math.max(1, Math.round(srcHeight * scale)),
  };
}

function loadImageElementFromFile(file: File | Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width || MAX_LOCAL_PORTRAIT_DIM,
        height: img.naturalHeight || img.height || MAX_LOCAL_PORTRAIT_DIM,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode portrait image.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Resizes and compresses a portrait image on an offscreen canvas (max 900px, WebP/JPEG 0.86)
 * so localStorage never overflows when signed out.
 */
export async function compressPortraitForLocalStorage(
  file: File | Blob,
  maxEdge = MAX_LOCAL_PORTRAIT_DIM,
  quality = LOCAL_PORTRAIT_QUALITY
): Promise<{ dataUrl: string; width: number; height: number }> {
  const loaded = await loadImageElementFromFile(file);
  try {
    const { width, height } = computeScaledDimensions(loaded.width, loaded.height, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas unavailable for portrait compression.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(loaded.source, 0, 0, width, height);

    let dataUrl = '';
    try {
      const webp = canvas.toDataURL('image/webp', quality);
      if (webp.startsWith('data:image/webp')) {
        dataUrl = webp;
      }
    } catch {
      // fall through to JPEG
    }

    if (!dataUrl) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    return { dataUrl, width, height };
  } finally {
    loaded.cleanup();
  }
}

/**
 * Uploads a custom portrait to Supabase `soul-assets/{uid}/portraits/` when signed in,
 * or resizes/compresses cleanly (max 900px, WebP/JPEG 0.86) for local persistence when signed out.
 */
export async function uploadOrCompressPortrait(
  file: File,
  options?: {
    soulId?: string;
  }
): Promise<PortraitUploadResult> {
  const check = isSupportedPortraitFile(file);
  if (!check.valid) {
    throw new Error(check.reason || 'Unsupported portrait file.');
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      const { data } = await client.auth.getUser();
      const uid = data?.user?.id;
      if (uid) {
        const prefix = options?.soulId ? `${options.soulId}-` : '';
        const publicUrl = await uploadSoulAsset(
          client,
          uid,
          'portraits',
          file,
          `${prefix}${file.name}`
        );
        return {
          url: publicUrl,
          storage: 'supabase',
        };
      }
    } catch (err) {
      // If user is signed in and upload fails, surface informative error only if truly authenticated;
      // otherwise fall back cleanly to local compression.
      const { data } = await client.auth.getUser().catch(() => ({ data: { user: null } }));
      if (data?.user?.id) {
        throw err instanceof Error
          ? err
          : new Error('Supabase portrait upload failed. Check soul-assets bucket policies.');
      }
    }
  }

  const compressed = await compressPortraitForLocalStorage(file);
  return {
    url: compressed.dataUrl,
    storage: 'local',
    width: compressed.width,
    height: compressed.height,
  };
}
