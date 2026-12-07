import { GoogleAuth } from 'google-auth-library';

/**
 * Google's SDKs normally read a service-account key from a file path in
 * GOOGLE_APPLICATION_CREDENTIALS, which Vercel (no filesystem) can't provide. credentialsB64
 * is the same base64'd key already used for the worker's Dockerfile, handed to GoogleAuth as
 * in-memory JSON instead of a file path — works anywhere an env var does. Falls back to the
 * SDK's normal application-default-credentials lookup when unset, unchanged from before.
 */
export function createGoogleAuth(scopes: string, credentialsB64?: string): GoogleAuth {
  const credentials = parseGoogleCredentials(credentialsB64);
  return credentials ? new GoogleAuth({ credentials, scopes }) : new GoogleAuth({ scopes });
}

/** The decoded service-account key, or undefined to fall back to application default credentials. */
export function parseGoogleCredentials(
  credentialsB64?: string,
): Record<string, string> | undefined {
  if (!credentialsB64) return undefined;
  return JSON.parse(Buffer.from(credentialsB64, 'base64').toString('utf8')) as Record<
    string,
    string
  >;
}

/**
 * The same key in the shape the Google GenAI SDK takes (`new GoogleGenAI({ vertexai: true, ...
 * })`), which otherwise only looks for application default credentials.
 */
export function genAiAuth(credentialsB64?: string): {
  googleAuthOptions?: { credentials: Record<string, string> };
} {
  const credentials = parseGoogleCredentials(credentialsB64);
  return credentials ? { googleAuthOptions: { credentials } } : {};
}
