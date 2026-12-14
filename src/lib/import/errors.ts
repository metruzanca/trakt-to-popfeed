export class ImportRequestError extends Error {
  readonly retryable: boolean;
  readonly auth: boolean;
  readonly status?: number;
  readonly code?: string;

  constructor(message: string, options: { retryable?: boolean; auth?: boolean; status?: number; code?: string } = {}) {
    super(message);
    this.name = 'ImportRequestError';
    this.retryable = options.retryable ?? false;
    this.auth = options.auth ?? false;
    this.status = options.status;
    this.code = options.code;
  }
}
