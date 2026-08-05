/**
 * Email domain typo correction — shared by the client (blur autocorrect)
 * and the server (silent normalisation after schema validation, before
 * storage/sending — only the domain changes, so validity is unaffected).
 * Map from the fleet sites (beautyflow/trapezlemezes lists merged).
 */

const DOMAIN_FIXES: Record<string, string> = {
  // gmail
  'gmail.hu': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmali.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'googlemail.hu': 'googlemail.com',
  // hotmail / outlook / yahoo
  'hotmail.hu': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'outlook.hu': 'outlook.com',
  'outlok.com': 'outlook.com',
  'yahoo.hu': 'yahoo.com',
  'yaho.com': 'yahoo.com',
  'yahho.com': 'yahoo.com',
  // icloud
  'icloud.hu': 'icloud.com',
  'iclod.com': 'icloud.com',
};

/** Returns the corrected email, or the input unchanged when no fix applies. */
export function correctEmailTypos(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase().trim();
  const fixed = DOMAIN_FIXES[domain];
  return fixed ? `${local}@${fixed}` : email;
}
