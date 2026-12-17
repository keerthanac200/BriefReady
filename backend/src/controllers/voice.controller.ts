import type { Request, Response } from 'express';
import { voiceService } from '../services/voice.service';
import { AppError } from '../utils/app-error';

export async function transcribeVoice(req: Request, res: Response): Promise<void> {
  const isMultipart = (req.headers['content-type'] ?? '').toLowerCase().includes('multipart/form-data');

  if (isMultipart && !req.file) {
    throw new AppError(
      400,
      'MISSING_AUDIO_FILE',
      'No audio file uploaded. Attach the recording in the "audio" multipart form field.'
    );
  }

  const result = await voiceService.transcribeVoiceInput({
    file: req.file
      ? {
          buffer: req.file.buffer,
          mimetype: req.file.mimetype,
          originalname: req.file.originalname,
          size: req.file.size,
        }
      : undefined,
    body: req.body,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
}
