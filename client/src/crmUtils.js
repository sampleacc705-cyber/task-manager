import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export const crm = (path, options) => api(`/crm${path}`, options);

export const localToday = () => new Date().toLocaleDateString('en-CA');
export function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d + days).toLocaleDateString('en-CA');
}

export function formatDay(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const formatDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
export const rupees = (n) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;

export function timeAgo(iso) {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function minutesToText(mins) {
  if (mins == null) return '–';
  if (mins < 60) return `${mins} min`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h`;
  return `${Math.round(mins / 1440)} d`;
}

// WhatsApp click-to-chat link for a +countrycode number.
export const whatsappLink = (phone) => `https://wa.me/${String(phone).replace(/\D/g, '')}`;

export const ownerLabel = (users, id) => {
  const u = users.find((x) => x.id === id);
  return u ? u.name || u.email : 'No owner';
};

// Follow-up state of an open lead: 'overdue', 'today', 'missing' or 'ok'.
export function followUpState(lead, today) {
  if (lead.stage === 'Enrolled' || lead.stage === 'Lost') return 'closed';
  if (!lead.next_follow_up) return 'missing';
  if (lead.next_follow_up < today) return 'overdue';
  if (lead.next_follow_up === today) return 'today';
  return 'ok';
}

// Loads something once and gives a reload function.
export function useLoad(loader, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setData(await loader());
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload]);
  return { data, error, setError, reload };
}

// Courses and team members, needed on most pages.
export function useLookups() {
  const { data } = useLoad(async () => {
    const [{ courses }, { users }] = await Promise.all([crm('/courses'), crm('/users')]);
    return { courses, users };
  });
  return data ?? { courses: [], users: [] };
}
