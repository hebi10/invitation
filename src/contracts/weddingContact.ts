// The public invitation dials the entered number. Reject extra text or extension digits.
export function isValidPhone(value?: string | null) {
  const text = value?.trim() ?? '';
  if (!text) return true;
  if (!/^\+?[\d ().-]+$/.test(text)) return false;
  const number = text.replace(/[ ().-]/g, '');
  if (number.startsWith('+')) return /^\+[1-9]\d{7,14}$/.test(number);
  return /^1\d{7}$/.test(number) || /^0\d{8,11}$/.test(number);
}

type Contact = { phone?: string };
type Person = Contact & { father?: Contact; mother?: Contact };

export function invalidFamilyPhone(couple: { groom: Person; bride: Person }) {
  for (const side of ['groom', 'bride'] as const) {
    const person = couple[side];
    const label = side === 'groom' ? '신랑' : '신부';
    if (!isValidPhone(person.phone)) return label;
    if (!isValidPhone(person.father?.phone)) return label + ' 측 아버지';
    if (!isValidPhone(person.mother?.phone)) return label + ' 측 어머니';
  }
  return null;
}
