import type { NextFunction, Request, Response } from 'express';
import multer, { MulterError } from 'multer';
import { env } from '../config/env';
import { AppError } from '../utils/app-error';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.VOICE_MAX_FILE_SIZE_BYTES,
    files: 1,
    fields: 10,
  },
});

const singleAudioHandler = upload.single('audio');

/**
 * Parses multipart/form-data audio uploads in memory (never persisting raw audio to disk).
 * Passes through non-multipart requests (such as application/json) unchanged.
 */
export function audioUploadMiddleware(req: Request, res: Response, next: NextFunction): void {
  const contentType = req.headers['content-type'] ?? '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    next();
    return;
  }

  singleAudioHandler(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError(
            413,
            'AUDIO_FILE_TOO_LARGE',
            `Audio file exceeds the maximum allowed size of ${Math.round(env.VOICE_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB`
          )
        );
        return;
      }

      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Audio file must be uploaded under the "audio" form field'
          )
        );
        return;
      }

      next(new AppError(400, 'UPLOAD_ERROR', err.message));
      return;
    }

    next(err);
  });
}
