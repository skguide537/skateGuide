import { randomBytes } from 'node:crypto';
import { getSessionSigningSecret } from '@/lib/session-config.server';

describe('getSessionSigningSecret', () => {
  const originalSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  test('rejects an unset value', () => {
    delete process.env.JWT_SECRET;
    expect(getSessionSigningSecret).toThrow('Session unavailable');
  });

  test.each(['', ' \t\n'])('rejects a blank value (%j)', (blank) => {
    process.env.JWT_SECRET = blank;
    expect(getSessionSigningSecret).toThrow('Session unavailable');
  });

  test('returns the configured value including surrounding whitespace', () => {
    const secret = ` ${randomBytes(16).toString('hex')}\t`;
    process.env.JWT_SECRET = secret;
    expect(getSessionSigningSecret() === secret).toBe(true);
  });
});
