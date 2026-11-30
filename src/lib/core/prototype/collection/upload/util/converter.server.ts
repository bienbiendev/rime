import type { JsonFile } from '#lib/core/prototype/collection/upload/types.js';
import { RimeError } from '#lib/core/errors/index.js';
import { logger } from '#lib/core/logger.server.js';
import { fileSizeToString } from '#lib/util/file.js';
import { readFile } from 'fs/promises';
import { getExtensionFromMimeType, getMimeTypeFromExtension } from './mime.js';

/**
 * A file sent as JSON, as a `File` with its name, size and type. `base64` is a data URI; the
 * JSON's `mimeType` wins over the URI's, and a type outside `mimeTypesMap` throws "File type not
 * supported", even with a `filename`. Without one, the file is named `file-<timestamp>.<ext>`.
 */
export const jsonFileToFile = (jsonFile: JsonFile) => {
  const base64String = jsonFile.base64;
  // Extract the actual base64 content after the data URI prefix
  const base64Content = base64String.split(',')[1];

  if (!base64Content) {
    throw new RimeError(RimeError.INVALID_DATA, 'Invalid base64 data format');
  }

  try {
    const byteCharacters = atob(base64Content);
    const byteNumbers = new Array(byteCharacters.length);

    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }

    const byteArray = new Uint8Array(byteNumbers);

    // Guess file type if not provided
    let mimeType = jsonFile.mimeType;
    if (!mimeType) {
      const base64Header = base64String.split(';')[0].split(':')[1];
      if (base64Header) {
        mimeType = base64Header;
      } else {
        mimeType = 'application/octet-stream';
      }
    }

    const extension = getExtensionFromMimeType(mimeType);
    if (!extension) {
      throw new RimeError(RimeError.INVALID_DATA, 'File type not supported');
    }

    const blob = new Blob([byteArray], { type: mimeType });

    const filename = jsonFile.filename || `file-${Date.now()}.${extension}`;
    const lastModified = jsonFile.lastModified || Date.now();
    const filesize = fileSizeToString(jsonFile.filesize || blob.size);

    return {
      filename,
      mimeType,
      filesize,
      file: new File([blob], filename, {
        type: mimeType,
        lastModified: lastModified
      })
    };
  } catch (err: any) {
    if (err instanceof RimeError) throw err;
    logger.error('Error converting base64 to File:', err.message);
    throw new RimeError(RimeError.INVALID_DATA, 'Invalid base64 content');
  }
};

/** Used by the e2e suites — each fixture's `api.test.ts` — to post an upload as base64. */
export async function filePathToBase64(filePath: string): Promise<string> {
  try {
    const data = await readFile(filePath);
    const ext = filePath.split('.').pop()?.toLowerCase() || '';
    const mimeType = getMimeTypeFromExtension(ext);
    if (!mimeType) {
      throw new Error(`Unsupported file extension: ${ext}`);
    }
    const base64 = data.toString('base64');
    return `data:${mimeType};base64,${base64}`;
  } catch (error: any) {
    logger.error('Error converting file path to base64:', error.message);
    throw error;
  }
}
