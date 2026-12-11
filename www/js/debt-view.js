// Small HTML pieces shared by the L&R screen and the global search sheet.

import { statusLabel, daysFromToday } from './debts.js';
import { formatDateShort } from './format.js';
import { esc } from './ui.js';

export function statusTag(record, info) {
  const cls = info.status === 'settled' ? 'settled' : info.status === 'partial' ? 'partial' : 'open';
  return `<span class="status ${cls}">${esc(statusLabel(record.kind, info.status))}</span>`;
}

// Second line of a record row: the due date plus a day-count chip. Three days
// or fewer (including today and overdue) fills the chip red; a settled record
// keeps only the date, since its countdown no longer matters.
export function dueState(record, info, today) {
  if (!record.dueDate) return { text: 'No due date', chip: '' };
  const days = daysFromToday(record.dueDate, today);
  if (days === null) return { text: 'No due date', chip: '' };
  const text = `Due ${formatDateShort(record.dueDate)}`;
  if (info.settled) return { text, chip: '' };
  const label = days === 0 ? 'Today'
    : days > 0 ? `${days} day${days === 1 ? '' : 's'}`
      : `${-days} day${days === -1 ? '' : 's'} late`;
  const soon = days <= 3 ? ' soon' : '';
  return { text, chip: `<span class="due-chip${soon}">${esc(label)}</span>` };
}
