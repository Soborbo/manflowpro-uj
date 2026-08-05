/**
 * Web app manifest — generated from config. The static file duplicated
 * config.name and config.brand.primary and drifted on every clone.
 */
import type { APIRoute } from 'astro';
import { config } from '../config';

export const prerender = true;

export const GET: APIRoute = () => {
  const manifest = {
    name: config.name,
    short_name: config.name.split(' ')[0],
    id: '/',
    start_url: '/',
    scope: '/',
    icons: [
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
    theme_color: config.brand.primary,
    background_color: '#ffffff',
    display: 'standalone',
  };

  return new Response(JSON.stringify(manifest, null, 2), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
};
