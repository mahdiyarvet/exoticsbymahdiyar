// Shared renderers for the client medical record (admin manage page + client portal).
// Every field is always rendered; empty values show a muted "ثبت نشده" placeholder.

export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c] as string));
}

export function faDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fa-IR');
}

export function formatAge(birthDate?: string | null): string {
  if (!birthDate) return '';
  const born = new Date(birthDate);
  const now = new Date();
  let months = (now.getFullYear() - born.getFullYear()) * 12 + now.getMonth() - born.getMonth();
  if (now.getDate() < born.getDate()) months--;
  if (months < 0) return '';
  if (months < 12) return `${months.toLocaleString('fa-IR')} ماه`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest
    ? `${years.toLocaleString('fa-IR')} سال و ${rest.toLocaleString('fa-IR')} ماه`
    : `${years.toLocaleString('fa-IR')} سال`;
}

const EMPTY = '<span class="rs-empty">ثبت نشده</span>';

function cell(value: unknown, raw = false): string {
  const text = String(value ?? '').trim();
  if (!text) return EMPTY;
  return raw ? text : esc(text).replace(/\n/g, '<br/>');
}

export const SEX_LABELS: Record<string, string> = { male: 'نر', female: 'ماده' };
export const NEUTER_LABELS: Record<string, string> = { yes: 'عقیم شده', no: 'عقیم نشده' };

type Row = [label: string, value: string, opts?: { wide?: boolean; alert?: boolean }];

function sheetRows(rows: Row[]): string {
  // Two label/value pairs per line; "wide" rows span the full width.
  const out: string[] = [];
  let pending: Row | null = null;
  const pair = (r: Row) => `<th scope="row">${esc(r[0])}</th><td${r[2]?.alert ? ' class="rs-alert-cell"' : ''}>${r[1]}</td>`;
  for (const r of rows) {
    if (r[2]?.wide) {
      if (pending) { out.push(`<tr>${pair(pending)}<th></th><td></td></tr>`); pending = null; }
      out.push(`<tr>${pair(r).replace('<td', '<td colspan="3"')}</tr>`);
    } else if (pending) {
      out.push(`<tr>${pair(pending)}${pair(r)}</tr>`);
      pending = null;
    } else {
      pending = r;
    }
  }
  if (pending) out.push(`<tr>${pair(pending)}<th></th><td></td></tr>`);
  return out.join('');
}

export function renderProfileSheet(pet: any, extra: { latestWeight?: string } = {}): string {
  const hasAllergy = Boolean(String(pet.allergies ?? '').trim());
  return sheetRows([
    ['نام', cell(pet.name)],
    ['گونه / نژاد', cell(pet.species_breed)],
    ['جنسیت', cell(SEX_LABELS[pet.sex] ?? '')],
    ['وضعیت عقیم‌سازی', cell(NEUTER_LABELS[pet.neutered] ?? '')],
    ['تاریخ تولد', cell(faDate(pet.birth_date))],
    ['سن', cell(formatAge(pet.birth_date))],
    ['رنگ‌بندی / نشانه‌ها', cell(pet.color_markings)],
    ['میکروچیپ / بند پا', cell(pet.microchip_band)],
    ['آخرین وزن', cell(extra.latestWeight)],
    ['مراجعه بعدی', cell(faDate(pet.next_visit_date))],
    ['جیره غذایی', cell(pet.diet), { wide: true }],
    ['محیط نگهداری', cell(pet.housing), { wide: true }],
    ['بیماری‌های زمینه‌ای', cell(pet.chronic_conditions), { wide: true }],
    ['داروهای مصرفی فعلی', cell(pet.current_medications), { wide: true }],
    ['حساسیت دارویی / آلرژی', hasAllergy ? `<strong>${esc(pet.allergies)}</strong>` : '<span class="rs-empty">موردی ثبت نشده</span>', { wide: true, alert: hasAllergy }],
    ['تشکیل پرونده', cell(faDate(pet.created_at))],
    ['آخرین به‌روزرسانی', cell(faDate(pet.updated_at))],
  ]);
}

export function renderOwnerSheet(client: any): string {
  return sheetRows([
    ['نام و نام خانوادگی', cell(client.full_name)],
    ['شماره تماس', cell(client.phone)],
    ['ایمیل', cell(client.email)],
    ['کد ملی', cell(client.national_id)],
    ['آدرس', cell(client.address), { wide: true }],
    ['تاریخ تشکیل پرونده', cell(faDate(client.created_at))],
    ['وضعیت پرونده', cell(client.status === 'closed' ? 'بسته' : client.status ? 'فعال' : '')],
  ]);
}

export function renderAllergyBanner(banner: HTMLElement, allergies?: string | null) {
  const text = String(allergies ?? '').trim();
  banner.hidden = false;
  banner.classList.toggle('rs-allergy-none', !text);
  banner.innerHTML = text
    ? `<span class="rs-allergy-icon" aria-hidden="true">⚠</span><div><b>هشدار حساسیت دارویی</b><span>${esc(text)}</span></div>`
    : `<span class="rs-allergy-icon" aria-hidden="true">✓</span><div><b>حساسیت دارویی</b><span>موردی ثبت نشده است</span></div>`;
}

/** Returns the allergy terms that appear in a drug name (case-insensitive, both directions). */
export function allergyMatches(allergies: string | null | undefined, drug: string): string[] {
  const d = drug.trim().toLowerCase();
  if (!d || !allergies) return [];
  const terms = allergies
    .split(/[،,؛;\n/]+|\s+و\s+/)
    .map((t) => t.replace(/^(حساسیت|آلرژی)(\s+(احتمالی|شدید))?\s+(به\s+)?/, '').trim().toLowerCase())
    .filter((t) => t.length >= 3);
  return terms.filter((t) => d.includes(t) || t.includes(d));
}

const SOAP_ROWS: [key: string, letter: string, label: string][] = [
  ['subjective', 'S', 'شرح حال (گزارش صاحب حیوان)'],
  ['objective', 'O', 'یافته‌های معاینه'],
  ['assessment', 'A', 'ارزیابی / تشخیص'],
  ['plan', 'P', 'برنامه درمان'],
];

export function renderSoapHistory(visits: any[], opts: { admin?: boolean } = {}): string {
  if (!visits.length) return '<p class="rs-none">هنوز ویزیتی ثبت نشده است.</p>';
  const sorted = [...visits].sort((a, b) => `${b.visit_date}${b.id}`.localeCompare(`${a.visit_date}${a.id}`));
  return sorted.map((v, i) => {
    const status = opts.admin
      ? `<span class="rs-tag ${v.is_visible_to_client ? 'rs-tag-on' : 'rs-tag-off'}">${v.is_visible_to_client ? 'قابل مشاهده برای مشتری' : 'مخفی از مشتری'}</span>`
      : '';
    return `
      <article class="rs-soap">
        <header>
          <span class="rs-soap-no">ویزیت ${(sorted.length - i).toLocaleString('fa-IR')}</span>
          <time>${esc(faDate(v.visit_date))}</time>
          ${status}
        </header>
        <table class="rs-soap-table"><tbody>
          ${SOAP_ROWS.map(([key, letter, label]) => `
            <tr><th scope="row"><span class="rs-letter">${letter}</span>${label}</th><td>${cell(v[key])}</td></tr>`).join('')}
        </tbody></table>
      </article>`;
  }).join('');
}
