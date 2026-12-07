/**
 * Redact API keys, Supabase secrets, JWTs, and Bearer tokens from error strings
 * before logging or returning safe diagnostics.
 */
export function redactSensitiveText(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/sb_(?:secret|publishable)_[0-9A-Za-z_-]{6,}/g, '[REDACTED]')
    .replace(/eyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/(Bearer\s+)[0-9A-Za-z._-]+/gi, '$1[REDACTED]')
    .replace(/([?&](?:key|api_key|apikey)=)[^&\s]+/gi, '$1[REDACTED]');
}
