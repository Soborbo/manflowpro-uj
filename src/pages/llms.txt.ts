/**
 * llms.txt — the AI-search surface, generated from config. The static file
 * was 100% demo data (services, areas, phone) with no generator, so every
 * clone shipped another business's facts to every LLM crawler until someone
 * remembered to hand-edit it.
 */
import type { APIRoute } from 'astro';
import { config } from '../config';
import { t } from '../i18n/utils';

export const prerender = true;

export const GET: APIRoute = () => {
  const lines: string[] = [
    `# ${config.name} — ${config.tagline}`,
    '',
    `> ${config.description}`,
    '',
    `## ${t('nav.services')}`,
    ...config.services.map(s => `- ${s.name}: /services/${s.slug}/`),
    '',
    `## ${t('nav.areas')}`,
    ...config.areas.map(a => `- ${a.name}: /areas/${a.slug}/`),
    '',
    `## ${t('nav.contact')}`,
    `- ${t('emails.adminLabels.phone')}: ${config.contact.phoneDisplay}`,
    `- ${t('emails.adminLabels.email')}: ${config.contact.email}`,
    `- ${config.address.street}, ${config.address.city}, ${config.address.postcode}`,
    `- ${t('nav.quote')}: ${config.forms.quotePath}`,
    '',
    '## Key pages',
    `- ${t('nav.home')}: /`,
    `- ${t('nav.quote')}: ${config.forms.quotePath}`,
    `- ${t('nav.about')}: /about/`,
    `- ${t('nav.services')}: /services/`,
    `- ${t('nav.areas')}: /areas/`,
    `- ${t('nav.blog')}: /blog/`,
    `- ${t('nav.contact')}: /contact/`,
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
