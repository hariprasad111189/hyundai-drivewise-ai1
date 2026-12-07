export type PdfErrorCode =
  | 'PDF_CORRUPTED'
  | 'PDF_ENCRYPTED'
  | 'PDF_EMPTY'
  | 'PDF_ZERO_PAGES'
  | 'PDF_TOO_MANY_PAGES'
  | 'PDF_EXTRACT_FAILED';

export class PdfProcessingError extends Error {
  readonly code: PdfErrorCode;
  readonly permanent: boolean;

  constructor(code: PdfErrorCode, message: string, permanent = true) {
    super(message);
    this.name = 'PdfProcessingError';
    this.code = code;
    this.permanent = permanent;
  }
}
