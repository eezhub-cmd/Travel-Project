/** The visa application form (components/VisaApplyPage.astro). */
import { countryName, isCountry } from '@gracelink/core/countries';
import { addDays, dateLabel, esc, getJson, isoDate, locale, t } from './common';
import { attachAutocomplete } from './search-form';
import { pick, sendRequest, type VisaInfo } from './services';

export function initApply(): void {
  const form = document.querySelector<HTMLFormElement>('[data-apply]');
  if (!form) return;
  const $ = <T extends Element = HTMLElement>(s: string) => form.querySelector<T>(s)!;
  const $$ = <T extends Element = HTMLElement>(s: string) => [...form.querySelectorAll<T>(s)];
  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const value = (name: string) => input(name).value.trim();
  const err = $('[data-error]'), next = $<HTMLButtonElement>('[data-next]'), back = $<HTMLButtonElement>('[data-back]');
  const today = isoDate(new Date());
  let step = 0, products: VisaInfo['global']['products'] = [];

  // ---- the trip, filled in from the search box ----
  const from = new URLSearchParams(location.search);
  for (const [name, id] of [['passport', '#a-from'], ['destination', '#a-to']] as const) {
    const code = (from.get(name) || '').toUpperCase();
    if (isCountry(code)) { input(name).value = code; $<HTMLInputElement>(id).value = countryName(code, locale()); }
  }
  input('arrival').min = input('departure').min = today;
  const arrival = from.get('arrival') || '';
  input('arrival').value = /^\d{4}-\d\d-\d\d$/.test(arrival) && arrival >= today ? arrival : addDays(today, 30);
  if (/^[1-9]$/.test(from.get('travellers') || '')) input('count').value = from.get('travellers')!;
  $$('[data-ac]').forEach(attachAutocomplete);

  /** The visas the team offers for this passport and destination; without any, the purpose of the trip. */
  const showProducts = () => {
    const passport = value('passport'), destination = value('destination');
    const list = passport && destination ? products.filter((p) => p.destination === destination && (!p.nationalities.length || p.nationalities.includes(passport))) : [];
    const kept = chosen()?.id;
    $('[data-products]').hidden = !list.length;
    $('[data-product-list]').innerHTML = !list.length ? '' : list.map((p) => `
      <label class="svc"><input type="radio" name="product" value="${esc(p.id)}" ${p.id === (kept ?? list[0].id) ? 'checked' : ''} /><span><strong>${esc(pick(p.name))}</strong>
        ${pick(p.description) ? `<small>${esc(pick(p.description))}</small>` : ''}
        ${([['va.stay', p.stay], ['va.processing', p.processing]] as const).map(([k, v]) => (pick(v) ? `<small>${esc(t(k))}: ${esc(pick(v))}</small>` : '')).join('')}
        ${pick(p.documents) ? `<small class="docs">${esc(t('va.documents'))}: ${esc(pick(p.documents))}</small>` : ''}
        ${pick(p.price_note) ? `<small class="price-note">${esc(pick(p.price_note))}</small>` : ''}</span></label>`).join('')
      + `<label class="svc"><input type="radio" name="product" value="" /><span><strong>${esc(t('va.notSure'))}</strong></span></label>`;
    if (list.length && !$('input[name=product]:checked')) $<HTMLInputElement>('input[name=product]').checked = true;
    showPurpose();
  };
  const chosen = () => { const id = form.querySelector<HTMLInputElement>('input[name=product]:checked')?.value; return id ? products.find((p) => p.id === id) : undefined; };
  const showPurpose = () => { $('[data-purpose]').hidden = !!chosen(); };
  form.addEventListener('gl:chosen', showProducts);
  form.addEventListener('change', (e) => { const n = (e.target as HTMLInputElement).name; if (n === 'product') showPurpose(); else if (step === 0 && !n) showProducts(); });

  getJson<VisaInfo>('/visa').then((v) => {
    if (!v.global.enabled) { off(); return; }
    products = v.global.products;
    showProducts();
  }).catch(off);
  function off() { form!.hidden = true; document.querySelector<HTMLElement>('[data-off]')!.hidden = false; }

  // ---- the travellers ----
  const people = $('[data-travellers]');
  const showTravellers = () => {
    const n = Number(value('count'));
    while (people.children.length > n) people.lastElementChild!.remove();
    while (people.children.length < n) {
      const i = people.children.length, card = $<HTMLTemplateElement>('[data-traveller]').content.firstElementChild!.cloneNode(true) as HTMLElement;
      const h = card.querySelector('h3')!;
      h.id = `a-t${i}`;
      h.textContent = t('va.traveller', { n: i + 1 });
      card.setAttribute('aria-labelledby', h.id);
      card.querySelectorAll<HTMLElement>('.field').forEach((f) => { const el = f.querySelector('input')!; el.id = `a-t${i}-${el.dataset.k}`; f.querySelector('label')!.htmlFor = el.id; });
      card.querySelector<HTMLInputElement>('[data-k=born_on]')!.max = today;
      people.appendChild(card);
    }
  };
  const travellers = () => [...people.children].map((c) => Object.fromEntries([...c.querySelectorAll<HTMLInputElement>('[data-k]')].map((i) => [i.dataset.k!, i.value.trim()])) as Record<'given_name' | 'family_name' | 'born_on' | 'passport_expiry', string>);

  const showSummary = () => {
    const visa = chosen(), out = value('departure');
    const rows = [
      [t('va.passport'), countryName(value('passport'), locale())], [t('va.destination'), countryName(value('destination'), locale())],
      [t('tab.visa'), visa ? pick(visa.name) : t(`va.p.${value('purpose')}`)],
      [t('va.arrival'), dateLabel(value('arrival'), { day: 'numeric', month: 'short', year: 'numeric' }) + (out ? ` – ${dateLabel(out, { day: 'numeric', month: 'short', year: 'numeric' })}` : '')],
      [t('va.travellers'), travellers().map((p) => `${p.given_name} ${p.family_name}`.trim()).join(', ')],
    ];
    $('[data-summary]').innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  };

  // ---- moving between the steps ----
  const problem = (): string => {
    if (step === 0) {
      if (!value('passport')) return t('va.e.passport');
      if (!value('destination')) return t('va.e.destination');
      if (value('passport') === value('destination')) return t('va.e.same');
      if (!value('arrival') || value('arrival') < today) return t('va.e.arrival');
      if (value('departure') && value('departure') < value('arrival')) return t('va.e.departure');
    } else if (step === 1) {
      for (const [i, p] of travellers().entries()) {
        const n = { n: i + 1 };
        if (!p.given_name || !p.born_on || !p.passport_expiry) return t('va.e.traveller', n);
        if (p.born_on > today || p.born_on < '1900-01-01') return t('va.e.born', n);
        if (p.passport_expiry <= value('arrival')) return t('va.e.expiry', n);
      }
    } else {
      if (value('name').length < 2 || !/^\+?[0-9 ()-]{7,20}$/.test(value('phone'))) return t('va.e.contact');
      if (value('email') && !input('email').checkValidity()) return t('va.e.email');
      if (!input('consent').checked) return t('va.e.consent');
    }
    return '';
  };
  const show = (m: string) => { err.textContent = m; err.hidden = !m; };
  const go = (to: number) => {
    step = to;
    show('');
    if (step === 1) showTravellers();
    if (step === 2) showSummary();
    for (const el of $$('[data-step]')) el.hidden = Number(el.dataset.step) !== step;
    $$('.apply-steps li').forEach((li, i) => li.classList.toggle('on', i <= step));
    back.hidden = step === 0;
    next.textContent = t(step === 2 ? 'va.send' : 'va.next');
    next.className = `btn ${step === 2 ? 'btn-wa' : 'btn-gold'}`;
    const panel = $(`[data-step="${step}"]`);
    panel.focus({ preventScroll: true });
    if (form.getBoundingClientRect().top < 84) form.parentElement!.scrollIntoView({ block: 'start' });
  };
  back.addEventListener('click', () => go(step - 1));
  form.addEventListener('input', () => show(''));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const wrong = problem();
    show(wrong);
    if (wrong) return;
    if (step < 2) { go(step + 1); return; }
    const visa = chosen();
    void sendRequest('/visa/apply', {
      passport: value('passport'), destination: value('destination'), purpose: visa?.purpose ?? value('purpose'), product: visa?.id ?? '', arrival: value('arrival'), departure: value('departure'),
      travellers: travellers(), name: value('name'), phone: value('phone'), email: value('email'), notes: value('notes'), locale: locale(), consent: true, website: input('website').value,
    }, {
      button: next, error: show,
      sent: (r) => {
        form.hidden = true;
        document.querySelector<HTMLElement>('[data-sent-text]')!.textContent = t('va.sent', { ref: r.reference });
        document.querySelector<HTMLAnchorElement>('[data-sent-link]')!.href = r.whatsappUrl;
        const box = document.querySelector<HTMLElement>('[data-sent]')!;
        box.hidden = false;
        box.focus({ preventScroll: true });
        box.parentElement!.scrollIntoView({ block: 'start' });
      },
    });
  });
}
