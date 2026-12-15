// Display helpers: money in whole rupees, short dates, period labels.

export function formatNumber(n) {
  return Math.round(n).toLocaleString('en-US');
}

export function formatRs(n) {
  return `Rs ${formatNumber(n)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDateShort(dateStr) {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]}`;
}

export function formatMonthYear(date) {
  return `${MONTHS[date.getMonth()].toUpperCase()} ${date.getFullYear()}`;
}

export function formatDateFull(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}

export function formatDateRange(from, to) {
  return from === to ? formatDateFull(from) : `${formatDateFull(from)} – ${formatDateFull(to)}`;
}

// Label on the right of the BALANCE row.
export function periodLabel(period, ref = new Date()) {
  if (period === 'all') return 'ALL TIME';
  if (period === 'day') return formatDateShort(
    `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`
  ).toUpperCase();
  if (period === 'week') return 'THIS WEEK';
  if (period === 'month') return formatMonthYear(ref);
  if (period === 'year') return String(ref.getFullYear());
  return '';
}
