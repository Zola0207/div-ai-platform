'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatPrice, paletteOf, type Product, type SiteDraft } from './blocks/site-types';
import { SiteImage } from './blocks/site-image';

export type CartItem = { id: string; qty: number };
export type PaymentMethod = 'pouzece' | 'prenos' | 'kartica';

const MAX_QTY = 20;

function storageKey(slug: string): string {
  return `div-cart:${slug}`;
}

function readStoredCart(slug: string): CartItem[] {
  try {
    const raw = localStorage.getItem(storageKey(slug));
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string')
      .map((item) => ({ id: item.id, qty: Math.min(MAX_QTY, Math.max(1, Number(item.qty) || 1)) }));
  } catch {
    // Privatni režim — korpa radi samo u ovoj sesiji.
    return [];
  }
}

// Korpa živi u pregledaču kupca. Cene se nikad ne pamte — uvek se čitaju iz
// kataloga, pa izmena cene u uređivaču važi odmah.
export function useShopCart(slug: string) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // localStorage ne postoji na serveru, pa se korpa čita tek posle
    // montiranja — server i klijent prvo prikažu isto, prazno stanje.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setItems(readStoredCart(slug));
    setReady(true);
  }, [slug]);

  useEffect(() => {
    if (!ready) return;
    try {
      if (items.length === 0) localStorage.removeItem(storageKey(slug));
      else localStorage.setItem(storageKey(slug), JSON.stringify(items));
    } catch {
      // Bez localStorage korpa i dalje radi dok je strana otvorena.
    }
  }, [items, ready, slug]);

  const add = useCallback((product: Product) => {
    setItems((current) => {
      const found = current.find((item) => item.id === product.id);
      if (found) {
        return current.map((item) => item.id === product.id ? { ...item, qty: Math.min(MAX_QTY, item.qty + 1) } : item);
      }
      return [...current, { id: product.id, qty: 1 }];
    });
  }, []);

  const setQty = useCallback((id: string, qty: number) => {
    setItems((current) => {
      if (qty <= 0) return current.filter((item) => item.id !== id);
      return current.map((item) => item.id === id ? { ...item, qty: Math.min(MAX_QTY, qty) } : item);
    });
  }, []);

  const remove = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  return { items, add, setQty, remove, clear, ready };
}

type CartLine = { product: Product; qty: number; total: number };

export function ShopCart({
  draft,
  slug,
  open,
  onClose,
  items,
  setQty,
  remove,
  clear,
  cardEnabled,
  paymentNotice,
}: {
  draft: SiteDraft;
  slug: string;
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
  cardEnabled: boolean;
  paymentNotice: string;
}) {
  const p = paletteOf(draft.accentColor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState<{ orderNumber: string; method: PaymentMethod } | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('pouzece');

  // Potvrda stiže ili iz forme ili sa povratka s plaćanja. Umesto efekta koji
  // prepisuje stanje, potvrda se izvodi iz oba izvora.
  const confirmation = completed ?? (paymentNotice ? { orderNumber: paymentNotice, method: 'kartica' as PaymentMethod } : null);

  const lines = useMemo<CartLine[]>(() => {
    const catalog = Array.isArray(draft.products) ? draft.products : [];
    return items.flatMap((item) => {
      const product = catalog.find((entry) => entry.id === item.id);
      if (!product || product.price <= 0) return [];
      return [{ product, qty: item.qty, total: product.price * item.qty }];
    });
  }, [draft.products, items]);

  const total = lines.reduce((sum, line) => sum + line.total, 0);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || lines.length === 0) return;

    const form = new FormData(event.currentTarget);
    const customer = {
      name: String(form.get('name') ?? '').trim(),
      phone: String(form.get('phone') ?? '').trim(),
      email: String(form.get('email') ?? '').trim(),
      address: String(form.get('address') ?? '').trim(),
      city: String(form.get('city') ?? '').trim(),
      postalCode: String(form.get('postalCode') ?? '').trim(),
      note: String(form.get('note') ?? '').trim(),
    };

    if (!customer.name || !customer.phone || !customer.address || !customer.city) {
      setError('Unesite ime, telefon, adresu i mesto.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      const res = await fetch('/api/shop/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug,
          items: lines.map((line) => ({ id: line.product.id, qty: line.qty })),
          customer,
          paymentMethod: method,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        orderNumber?: string;
        checkoutUrl?: string;
        paymentMethod?: PaymentMethod;
      };

      if (!res.ok || !data.orderNumber) {
        setError(data.error || 'Porudžbinu nije moguće poslati. Pokušajte ponovo ili nas pozovite.');
        return;
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      clear();
      setCompleted({ orderNumber: data.orderNumber, method: data.paymentMethod ?? method });
    } catch {
      setError('Porudžbinu nije moguće poslati. Proverite vezu i pokušajte ponovo.');
    } finally {
      setBusy(false);
    }
  };

  return <div className="fixed inset-0 z-[95] flex justify-end" role="dialog" aria-modal="true" aria-label="Korpa">
    <button type="button" aria-label="Zatvori korpu" onClick={onClose} className="site-cart-backdrop absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]" />
    <aside className="site-cart-panel relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-slate-400">Porudžbina</p>
          <h2 className="text-base font-black text-slate-900">Vaša korpa</h2>
        </div>
        <button type="button" onClick={onClose} className="rounded-full border border-slate-200 px-3 py-1.5 text-[10px] font-bold text-slate-500 transition hover:bg-slate-50">
          Zatvori
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {confirmation ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-700">Porudžbina primljena</p>
            <p className="mt-2 text-sm font-bold text-emerald-900">Broj: {confirmation.orderNumber}</p>
            <p className="mt-2 text-[11px] leading-5 text-emerald-800">
              {confirmation.method === 'kartica'
                ? 'Plaćanje karticom je zabeleženo. Javljamo se radi potvrde slanja.'
                : confirmation.method === 'prenos'
                  ? 'Podatke za uplatu šaljemo na vaš telefon ili email. Roba se šalje po uplati.'
                  : 'Plaćate kuriru pri preuzimanju. Javljamo se radi potvrde.'}
            </p>
            <button type="button" onClick={() => { setCompleted(null); onClose(); }} className="mt-3 rounded-xl bg-white px-3 py-2 text-[10px] font-black uppercase tracking-[0.14em] text-emerald-800">
              Nazad na sajt
            </button>
          </div>
        ) : lines.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-[11px] font-semibold leading-5 text-slate-500">
            Korpa je prazna. Dodajte proizvod iz kataloga.
          </p>
        ) : (
          <div className="space-y-3">
            {lines.map((line) => (
              <div key={line.product.id} className="flex gap-3 rounded-2xl border border-slate-100 p-2.5">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                  <SiteImage src={line.product.imageUrl} alt={line.product.name} className="h-full w-full object-cover" fallback={<span className="flex h-full w-full items-center justify-center text-lg" aria-hidden="true">{draft.icon}</span>} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-bold text-slate-900">{line.product.name}</p>
                  <p className="text-[10px] font-semibold text-slate-500">{formatPrice(line.product.price)}</p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <button type="button" aria-label={`Manje — ${line.product.name}`} onClick={() => setQty(line.product.id, line.qty - 1)} className="h-6 w-6 rounded-lg border border-slate-200 text-xs font-black text-slate-600">−</button>
                    <span className="w-6 text-center text-[11px] font-bold text-slate-800">{line.qty}</span>
                    <button type="button" aria-label={`Više — ${line.product.name}`} onClick={() => setQty(line.product.id, line.qty + 1)} className="h-6 w-6 rounded-lg border border-slate-200 text-xs font-black text-slate-600">+</button>
                    <button type="button" onClick={() => remove(line.product.id)} className="ml-auto text-[9px] font-bold uppercase tracking-[0.12em] text-rose-600">Ukloni</button>
                  </div>
                </div>
                <p className="shrink-0 self-end text-[11px] font-black text-slate-800">{formatPrice(line.total)}</p>
              </div>
            ))}

            <form onSubmit={submit} className="space-y-2.5 pt-2">
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-slate-400">Podaci za dostavu</p>
              <input name="name" required placeholder="Ime i prezime" autoComplete="name" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium outline-none focus:border-slate-400 focus:bg-white" />
              <div className="grid grid-cols-2 gap-2">
                <input name="phone" required placeholder="Telefon" autoComplete="tel" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium outline-none focus:border-slate-400 focus:bg-white" />
                <input name="email" type="email" placeholder="Email (opciono)" autoComplete="email" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium outline-none focus:border-slate-400 focus:bg-white" />
              </div>
              <input name="address" required placeholder="Adresa i broj" autoComplete="street-address" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium outline-none focus:border-slate-400 focus:bg-white" />
              <div className="grid grid-cols-2 gap-2">
                <input name="city" required placeholder="Mesto" autoComplete="address-level2" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium outline-none focus:border-slate-400 focus:bg-white" />
                <input name="postalCode" placeholder="Poštanski broj" autoComplete="postal-code" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium outline-none focus:border-slate-400 focus:bg-white" />
              </div>
              <textarea name="note" rows={2} placeholder="Napomena (opciono)" className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium outline-none focus:border-slate-400 focus:bg-white" />

              <p className="pt-1 text-[9px] font-bold uppercase tracking-[0.2em] text-slate-400">Plaćanje</p>
              <div className="space-y-1.5">
                <PaymentOption value="pouzece" method={method} onChange={setMethod} title="Pouzećem" note="Plaćate kuriru pri preuzimanju." />
                <PaymentOption value="prenos" method={method} onChange={setMethod} title="Uplata na račun" note="Podatke za uplatu šaljemo posle porudžbine." />
                {cardEnabled && <PaymentOption value="kartica" method={method} onChange={setMethod} title="Kartica" note="Sigurno plaćanje karticom preko Stripe-a." />}
              </div>

              {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[10px] font-semibold leading-4 text-rose-700">{error}</p>}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl px-4 py-3 text-xs font-black uppercase tracking-[0.14em] transition disabled:cursor-not-allowed disabled:opacity-60"
                style={{ backgroundColor: p.accent, color: p.onAccent }}
              >
                {busy ? 'Šaljem…' : `Poruči — ${formatPrice(total)}`}
              </button>
              <p className="pb-2 text-center text-[9px] leading-4 text-slate-400">Bez kreditne kartice na sajtu. Podaci se koriste samo za dostavu.</p>
            </form>
          </div>
        )}
      </div>
    </aside>
  </div>;
}

function PaymentOption({ value, method, onChange, title, note }: {
  value: PaymentMethod;
  method: PaymentMethod;
  onChange: (value: PaymentMethod) => void;
  title: string;
  note: string;
}) {
  const active = method === value;
  return <label className={`flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 transition ${active ? 'border-slate-900 bg-slate-50' : 'border-slate-200 hover:bg-slate-50'}`}>
    <input type="radio" name="payment" value={value} checked={active} onChange={() => onChange(value)} className="mt-0.5 h-3.5 w-3.5" />
    <span>
      <span className="block text-[11px] font-bold text-slate-800">{title}</span>
      <span className="block text-[9px] leading-4 text-slate-500">{note}</span>
    </span>
  </label>;
}

// Lebdeće dugme sa brojem proizvoda — vidljivo tek kad korpa nije prazna.
export function CartButton({ count, total, accent, onOpen }: {
  count: number;
  total: number;
  accent: string;
  onOpen: () => void;
}) {
  if (count <= 0) return null;
  const p = paletteOf(accent);
  return <button
    type="button"
    onClick={onOpen}
    className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-3 text-[11px] font-black uppercase tracking-[0.14em] shadow-xl transition hover:scale-[1.02]"
    style={{ backgroundColor: p.accent, color: p.onAccent }}
  >
    <span key={count} className="site-count-pop">Korpa ({count})</span>
    <span className="opacity-80">{formatPrice(total)}</span>
  </button>;
}
