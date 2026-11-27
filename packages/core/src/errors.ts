export type SealpixelErrorCode =
  | 'SOURCE_MISMATCH'
  | 'INVALID_EDIT_LOG'
  | 'UNKNOWN_PLUGIN'
  | 'OPTION_VIOLATION'
  | 'ABORTED'
  | 'NO_SOURCE'
  | 'NOT_RESIDENT'
  | 'DOWNLOAD_UNSUPPORTED'
  | 'KERNEL_FAILED'
  | 'INVALID_REQUEST'
  | 'SOURCE_UNAVAILABLE'
  | 'FORBIDDEN_SOURCE'
  | 'FORBIDDEN_DESTINATION'
  | 'TIMEOUT'
  | 'BUSY'
  | import('@sealpixel/wasm').SealpixelErrorCode;

export class SealpixelError extends Error {
  override readonly name: SealpixelErrorCode;
  readonly details: unknown;

  constructor(code: SealpixelErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = code;
    this.details = details;
  }

  /** Re-throws core errors unchanged and wraps everything else. */
  static from(error: unknown): SealpixelError {
    if (error instanceof SealpixelError) return error;
    if (error instanceof Error && /^[A-Z_]+$/.test(error.name)) {
      return new SealpixelError(
        error.name as SealpixelErrorCode,
        error.message,
        (error as { details?: unknown }).details,
      );
    }
    return new SealpixelError('INVALID_EDIT_LOG', String(error));
  }
}
