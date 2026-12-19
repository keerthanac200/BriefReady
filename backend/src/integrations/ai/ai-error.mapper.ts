import type { SerializedAIError } from '@briefready/ai';
import { AppError } from '../../utils/app-error';

/**
 * Maps @briefready/ai serialized errors into consistent backend AppError codes and HTTP statuses.
 */
export function mapSerializedAiErrorToAppError(error: SerializedAIError): AppError {
  const details = error.details ? { issues: error.details } : undefined;
  switch (error.code) {
    case 'TIMEOUT':
      return new AppError(504, 'AI_SERVICE_TIMEOUT', error.message, details);
    case 'RATE_LIMITED':
      return new AppError(429, 'AI_RATE_LIMITED', error.message, details);
    case 'SCHEMA_VALIDATION_FAILED':
      return new AppError(502, 'INVALID_AI_RESPONSE', error.message, details);
    case 'INVALID_INPUT':
      return new AppError(400, 'VALIDATION_ERROR', error.message, details);
    case 'MISSING_CONFIG':
    case 'UNSAFE_ENVIRONMENT':
      return new AppError(503, 'AI_CONFIGURATION_ERROR', error.message, details);
    case 'PROVIDER_ERROR':
    default:
      return new AppError(error.statusCodeHint || 502, 'AI_SERVICE_ERROR', error.message, details);
  }
}
