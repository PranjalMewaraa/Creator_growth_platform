// Where the calls to action go: the product's own sign-in, on whatever host it runs. Set
// NEXT_PUBLIC_APP_URL at build time for production (e.g. https://app.lumexmedia.co).
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export const signUpUrl = `${APP_URL}/sign-in`;
export const signInUrl = `${APP_URL}/sign-in`;
