import type { NextConfig } from 'next';

// The marketing site: static pages, no workspace packages, nothing server-side beyond the
// language redirect in src/proxy.ts. Kept apart from apps/web so it can be deployed on its own
// domain (lumexmedia.co) while the product lives at the app URL.
const nextConfig: NextConfig = {};

export default nextConfig;
