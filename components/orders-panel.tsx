'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase';

export type ShopOrder = {
  id: string;
  order_number: string;
  customer_name: string;
  phone: string;
  email: string | null;
  address: string;
  city: string;
  postal_code: string | null;
  note: string | null;
  payment_method: string;
  status: string;
  total: number;
  currency: string;
  items: { name?: string; qty?: number }[];
  itemsLabel: string;
  totalLabel: string;
  siteName: string;
  siteSlug: string;
  paid: boolean;
  created_at: string;
};

export const ORDER_STATUSES = ['Novo', 'U obradi', 'Poslato', 'Završeno', 'Otkazano'] as const;

const STATUS_STYLE: Record<string, string> = {
  Novo: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  'U obradi': 'border-amber-200 bg-amber-50 text-amber-700',
  Poslato: 'border-sky-200 bg-sky-50 text-sky-700',
  Završeno: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Otkazano: 'border-rose-200 bg-rose-50 text-rose-700',
};

const PAYMENT_LABEL: Record<string, string> = {
  pouzece: 'Pouzećem',
  prenos: 'Uplata na račun',
  kartica: 'Kartica',
};

async function authToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('sr-RS', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}

export default function OrdersPanel({ editable }: { editable: boolean }) {
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [busy, setBusy] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<string>('Svi');
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      const token = await authToken();
      setNotice('');
      if (!token) {
        setNotice('Prijavite se da vidite porudžbine.');
        setOrders([]);
        return;
      }
      const res = await fetch('/api/shop/order', { headers: { Authorization: `Bearer ${token}` } });
      const data = (await res.json()) as { orders?: ShopOrder[]; error?: string };
      if (!res.ok) {
        setNotice(data.error || 'Porudžbine nisu mogle da se učitaju.');
        return;
      }
      setOrders(data.orders ?? []);
    } catch {
      setNotice('Porudžbine nisu mogle da se učitaju. Proverite vezu.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    // Porudžbine se učitavaju sa servera — jedini izvor podataka za panel.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { Svi: orders.length };
    for (const status of ORDER_STATUSES) map[status] = 0;
    for (const order of orders) map[order.status] = (map[order.status] ?? 0) + 1;
    return map;
  }, [orders]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (filter !== 'Svi' && order.status !== filter) return false;
      if (!term) return true;
      return [order.order_number, order.customer_name, order.phone, order.city, order.itemsLabel, order.siteName]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [orders, filter, query]);

  const setStatus = async (id: string, status: string) => {
    if (!editable) return;
    setSavingId(id);
    setNotice('');
    try {
      const token = await authToken();
      if (!token) {
        setNotice('Sesija je istekla. Prijavite se ponovo.');
        return;
      }
      const res = await fetch('/api/shop/order', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setNotice(data.error || 'Status nije sačuvan.');
        return;
      }
      setOrders((current) => current.map((order) => (order.id === id ? { ...order, status } : order)));
    } catch {
      setNotice('Status nije sačuvan. Pokušajte ponovo.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Ukupno" value={orders.length.toString()} />
        <Stat label="Novi" value={(counts.Novo ?? 0).toString()} />
        <Stat label="U obradi" value={(counts['U obradi'] ?? 0).toString()} />
        <Stat label="Poslato" value={(counts.Poslato ?? 0).toString()} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {['Svi', ...ORDER_STATUSES].map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${filter === status ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            {status} <span className="opacity-60">{counts[status] ?? 0}</span>
          </button>
        ))}
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Traži po broju, imenu ili gradu"
          className="ml-auto w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium outline-none focus:border-indigo-400 sm:w-auto"
        />
        <button type="button" onClick={() => { setBusy(true); void load(); }} disabled={busy} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">
          {busy ? 'Učitavam…' : 'Osveži'}
        </button>
      </div>

      {notice && <p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold leading-5 text-amber-800">{notice}</p>}

      {busy ? (
        <p className="mt-6 rounded-2xl bg-slate-50 px-4 py-8 text-center text-xs font-semibold text-slate-500">Učitavam porudžbine…</p>
      ) : visible.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-slate-50 px-4 py-8 text-center text-xs font-semibold leading-5 text-slate-500">
          {orders.length === 0 ? 'Još nema porudžbina. Kada kupac poruči sa sajta, porudžbina se pojavi ovde.' : 'Nema porudžbina za ovaj filter.'}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {visible.map((order) => (
            <article key={order.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-black text-slate-900">{order.order_number}</p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {formatDate(order.created_at)}{order.siteName ? ` · ${order.siteName}` : ''}{order.siteSlug ? ` · ${order.siteSlug}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${STATUS_STYLE[order.status] ?? STATUS_STYLE.Novo}`}>{order.status}</span>
                  {order.paid && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">Plaćeno</span>}
                  <span className="text-sm font-black text-slate-900">{order.totalLabel}</span>
                </div>
              </div>

              <p className="mt-2 text-xs font-semibold text-slate-700">{order.itemsLabel}</p>

              <div className="mt-3 grid gap-1 border-t border-slate-100 pt-3 text-[11px] leading-5 text-slate-600 sm:grid-cols-2">
                <p><span className="font-bold text-slate-800">{order.customer_name}</span> · {order.phone}</p>
                <p>{order.address}, {order.postal_code ? `${order.postal_code} ` : ''}{order.city}</p>
                <p className="sm:col-span-2">
                  Plaćanje: <span className="font-bold text-slate-800">{PAYMENT_LABEL[order.payment_method] ?? order.payment_method}</span>
                  {order.email ? <> · Email: <span className="font-bold text-slate-800">{order.email}</span></> : null}
                </p>
                {order.note && <p className="sm:col-span-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-500">Napomena: {order.note}</p>}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <a href={`tel:${order.phone.replace(/[^\d+]/g, '')}`} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50">Pozovi</a>
                {order.email && <a href={`mailto:${order.email}?subject=${encodeURIComponent(`Porudžbina ${order.order_number}`)}`} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50">Email</a>}
                <select
                  aria-label={`Status porudžbine ${order.order_number}`}
                  value={order.status}
                  disabled={!editable || savingId === order.id}
                  onChange={(event) => void setStatus(order.id, event.target.value)}
                  className="ml-auto rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-400 disabled:opacity-50"
                >
                  {ORDER_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="mt-4 text-xs text-slate-400">Prikazuju se porudžbine za sajtove sa vašeg naloga. Kupac ne vidi ovaj panel.</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-3">
    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
    <p className="mt-1 text-xl font-black text-slate-900">{value}</p>
  </div>;
}
