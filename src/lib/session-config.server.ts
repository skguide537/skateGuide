export function getSessionSigningSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret?.trim()) {
    throw new Error('Session unavailable');
  }
  return secret;
}
