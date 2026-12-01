/**
 * Phone numbers in international (E.164) form: "+" then the country calling
 * code and the national number, digits only. Import-free so the app and the
 * edge functions share it.
 *
 * A number written for local dialling ("617 573 8000", "020 7911 5000") is
 * only completed when the organisation's country is confirmed; otherwise it
 * is dropped rather than guessed (2026-11-30 lead list audit).
 */

// ISO 3166-1 alpha-2 -> country calling code.
const CALLING_CODES: Record<string, string> = {
  US: '1', CA: '1', PR: '1', JM: '1', TT: '1', BS: '1', BB: '1', DO: '1',
  MX: '52', GT: '502', SV: '503', HN: '504', NI: '505', CR: '506', PA: '507', CU: '53',
  AR: '54', BR: '55', CL: '56', CO: '57', VE: '58', BO: '591', EC: '593', PY: '595', PE: '51', UY: '598',
  GB: '44', IE: '353', FR: '33', DE: '49', ES: '34', PT: '351', IT: '39', NL: '31', BE: '32', LU: '352',
  CH: '41', AT: '43', LI: '423', MC: '377', AD: '376', MT: '356', CY: '357', GR: '30',
  DK: '45', SE: '46', NO: '47', FI: '358', IS: '354', EE: '372', LV: '371', LT: '370',
  PL: '48', CZ: '420', SK: '421', HU: '36', SI: '386', HR: '385', BA: '387', RS: '381', ME: '382',
  MK: '389', AL: '355', XK: '383', BG: '359', RO: '40', MD: '373', UA: '380', BY: '375', RU: '7',
  TR: '90', IL: '972', PS: '970', JO: '962', LB: '961', SA: '966', AE: '971', QA: '974', KW: '965',
  BH: '973', OM: '968', EG: '20', MA: '212', DZ: '213', TN: '216', LY: '218', IQ: '964', IR: '98',
  NG: '234', GH: '233', KE: '254', ZA: '27', ET: '251', TZ: '255', UG: '256', RW: '250', SN: '221',
  CI: '225', CM: '237', ZW: '263', ZM: '260', BW: '267', NA: '264', MU: '230', AO: '244', MZ: '258',
  IN: '91', PK: '92', BD: '880', LK: '94', NP: '977', CN: '86', HK: '852', TW: '886', JP: '81',
  KR: '82', SG: '65', MY: '60', ID: '62', TH: '66', VN: '84', PH: '63', KZ: '7', UZ: '998',
  AU: '61', NZ: '64', FJ: '679',
};

// Countries where the leading 0 belongs to the number and is dialled from abroad.
const KEEPS_LEADING_ZERO = new Set(['IT', 'SM', 'VA']);

export function callingCode(country: string | null | undefined): string | null {
  return country ? CALLING_CODES[country.toUpperCase()] ?? null : null;
}

/**
 * The number in E.164 form, or null when it cannot be stated with certainty:
 * a local number with no known country, or a length no phone number has.
 */
export function toE164(raw: string | null | undefined, country?: string | null): string | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  // "+44 (0)20 ..." : the bracketed trunk 0 is not dialled from abroad.
  const compact = text.replace(/\(0\)/g, '').replace(/[^\d+]/g, '');
  let international: string | null = null;
  if (compact.startsWith('+')) international = compact.slice(1).replace(/\+/g, '');
  else if (compact.startsWith('00')) international = compact.slice(2);
  else {
    const code = callingCode(country);
    if (!code) return null;
    let national = compact;
    if (code === '1') {
      // North American numbers: 10 digits, optionally written with the leading 1.
      if (national.length === 11 && national.startsWith('1')) national = national.slice(1);
      if (national.length !== 10) return null;
    } else {
      if (national.startsWith(code) && national.length > code.length + 7) return toE164(`+${national}`);
      if (!KEEPS_LEADING_ZERO.has(country!.toUpperCase())) national = national.replace(/^0+/, '');
    }
    international = `${code}${national}`;
  }
  return /^[1-9]\d{7,14}$/.test(international) ? `+${international}` : null;
}
