const BOT_PATTERN = /bot|crawler|spider|headless|preview|facebookexternalhit|slurp/i;

export function isLikelyBot(userAgent: string): boolean {
  return !userAgent || BOT_PATTERN.test(userAgent);
}
