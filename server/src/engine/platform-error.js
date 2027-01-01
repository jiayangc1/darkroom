/** A failed call to YouTube, Instagram or TikTok. */
export class PlatformError extends Error {
  /** @param {{ status?: number, reason?: string, reconnect?: boolean, retryable?: boolean }} info */
  constructor(message, { status = 0, reason = '', reconnect = false, retryable } = {}) {
    super(message);
    Object.assign(this, { status, reason, reconnect });
    /** Worth trying again: network trouble, rate limits and server errors. */
    this.retryable = retryable ?? (!reconnect && (status === 0 || status === 429 || status >= 500));
  }
}
