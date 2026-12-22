/** Countries and territories by ISO 3166-1 code. Their names come from Intl.DisplayNames, in English or Arabic. */
export const COUNTRY_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ '
  + 'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ '
  + 'OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ '
  + 'UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW').split(' ');

const known = new Set(COUNTRY_CODES);
export const isCountry = (code: string) => known.has(code);

const names: Partial<Record<'en' | 'ar', Intl.DisplayNames>> = {};
export function countryName(code: string, locale: 'en' | 'ar'): string {
  try { return (names[locale] ??= new Intl.DisplayNames([locale], { type: 'region' })).of(code) || code; } catch { return code; }
}

/** Short names people type. */
const ALSO: Record<string, string[]> = {
  GB: ['uk', 'england', 'britain', 'great britain', 'scotland', 'wales', 'بريطانيا', 'انجلترا'], US: ['usa', 'america', 'امريكا'], AE: ['uae', 'emirates', 'dubai', 'دبي'],
  SA: ['ksa', 'saudi'], TR: ['turkey'], CZ: ['czech republic'], CI: ['ivory coast'], NL: ['holland'], KR: ['korea'], MM: ['burma'],
};
/** Lower case, without accents, and with Arabic letters that are often swapped written alike. */
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0655]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();

/** The country whose name, code or usual short name is exactly what was typed, or ''. */
export function exactCountry(typed: string, locale: 'en' | 'ar'): string {
  const q = plain(typed);
  if (!q) return '';
  return COUNTRY_CODES.find((code) => plain(code) === q || [countryName(code, locale), countryName(code, 'en'), ...(ALSO[code] || [])].some((n) => plain(n) === q)) ?? '';
}

/** Countries matching what was typed, best first: names starting with it, then names with a word starting with it. */
export function findCountries(typed: string, locale: 'en' | 'ar', max = 8): { code: string; name: string }[] {
  const q = plain(typed);
  if (!q) return [];
  const rank = (code: string) => {
    if (plain(code) === q) return 0;
    const list = [countryName(code, locale), countryName(code, 'en'), ...(ALSO[code] || [])].map(plain);
    if (list.includes(q)) return 0;
    if (list.some((n) => n.startsWith(q) || n.startsWith('ال' + q))) return 1;
    return list.some((n) => n.includes(' ' + q) || n.includes(' ال' + q)) ? 2 : 9;
  };
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, locale), r: rank(code) })).filter((c) => c.r < 9)
    .sort((a, b) => a.r - b.r || a.name.localeCompare(b.name, locale)).slice(0, max).map(({ code, name }) => ({ code, name }));
}
