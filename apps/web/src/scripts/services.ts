/** Shared by the search box and the visa and services pages: what /api/visa answers, and sending a request to the team. */
import type { GeneralService, GlobalVisaProduct } from '@gracelink/core/global-visa';
import { api, locale, localeHref, t } from './common';

export type Loc = { en: string; ar: string };
export interface VisaInfo {
  enabled: boolean;
  services: { id: string; name: Loc; description: Loc }[];
  global: { enabled: boolean; products: Omit<GlobalVisaProduct, 'active'>[] };
  general: Omit<GeneralService, 'active'>[];
}
export const pick = (l: Loc) => l[locale()] || l.en;

/** Where a general service opens: the KSA residents' page, its request form, or its own link. */
export const serviceHref = (s: Omit<GeneralService, 'active'>) =>
  s.opens === 'ksa_residents' ? localeHref('/visa/') : s.opens === 'link' ? s.link : `${localeHref('/services/')}?service=${encodeURIComponent(s.id)}`;

/** Sends a form to the team: it is stored, then WhatsApp opens with the summary. Call it straight from the click. */
export async function sendRequest(path: string, body: unknown, ui: { button: HTMLButtonElement; error: (message: string) => void; sent: (r: { reference: string; whatsappUrl: string }) => void }) {
  // open the window now, inside the click, so pop-up blockers allow it
  const win = window.open('', '_blank');
  ui.button.disabled = true;
  try {
    const r = await fetch(api(path), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    // the server's own messages are in English
    if (!r.ok) { win?.close(); ui.error((locale() === 'en' && (j.issues?.[0]?.message || j.error)) || t('visa.error')); return; }
    ui.sent(j);
    if (win) win.location.href = j.whatsappUrl; else location.href = j.whatsappUrl;
  } catch {
    win?.close();
    ui.error(t('visa.error'));
  } finally {
    ui.button.disabled = false;
  }
}
