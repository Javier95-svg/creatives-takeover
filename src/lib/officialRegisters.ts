/** Official company registers our people search may cite, by the address of their public page. */
const REGISTERS: Array<[RegExp, string]> = [
  [/^https:\/\/virksomhet\.brreg\.no\//, 'Norwegian business register'],
  [/^https:\/\/ares\.gov\.cz\//, 'Czech business register'],
  [/^https:\/\/find-and-update\.company-information\.service\.gov\.uk\//, 'UK company register'],
];
export const registerName = (url: string | null | undefined): string | null => REGISTERS.find(([address]) => address.test(url ?? ''))?.[1] ?? null;
