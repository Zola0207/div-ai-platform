'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { SitePreview, type Booking, type SiteDraft } from './site-preview';
import SiteApp from './site-app';
import SiteEffects from './site-effects';
import { CartButton, ShopCart, useShopCart } from './shop-cart';
import type { Product } from './blocks/site-types';

export default function PublicSite({
  draft,
  siteId,
  slug,
  initialBookings,
  cardEnabled = false,
}: {
  draft: SiteDraft;
  siteId: string;
  slug: string;
  initialBookings: Booking[];
  cardEnabled?: boolean;
}) {
  const [bookingMessage, setBookingMessage] = useState('');
  const [bookings, setBookings] = useState<Booking[]>(initialBookings);
  const [cartOpen, setCartOpen] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState('');
  const [toast, setToast] = useState<{ id: number; name: string } | null>(null);
  const { items, add, setQty, remove, clear } = useShopCart(slug);

  // Kratka potvrda da je proizvod u korpi — nestaje sama.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  const addToCart = (product: Product) => {
    add(product);
    setToast({ id: Date.now(), name: product.name });
  };

  const { count, total } = useMemo(() => {
    const catalog = Array.isArray(draft.products) ? draft.products : [];
    return items.reduce((acc, item) => {
      const product = catalog.find((entry) => entry.id === item.id);
      if (!product) return acc;
      return { count: acc.count + item.qty, total: acc.total + product.price * item.qty };
    }, { count: 0, total: 0 });
  }, [draft.products, items]);

  // Povratak sa plaćanja karticom: provera ide na server, ne u pregledaču.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('sesija');
    if (!sessionId) return;

    void (async () => {
      try {
        const res = await fetch('/api/shop/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        });
        const data = (await res.json()) as { paid?: boolean; orderNumber?: string };
        if (data.paid && data.orderNumber) {
          clear();
          setPaymentNotice(data.orderNumber);
          setCartOpen(true);
        }
      } catch {
        // Ako provera padne, porudžbina i dalje postoji — vlasnik je vidi.
      } finally {
        const clean = new URL(window.location.href);
        clean.searchParams.delete('placeno');
        clean.searchParams.delete('sesija');
        window.history.replaceState({}, '', `${clean.pathname}${clean.search}${clean.hash}`);
      }
    })();
  }, [clear]);

  // Jedna poseta po sesiji po sajtu — bez kolačića i bez ličnih podataka.
  useEffect(() => {
    const key = `div-view-${siteId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // Privatni režim može da blokira sessionStorage — tada samo brojimo.
    }

    let sessionId = '';
    try {
      sessionId = sessionStorage.getItem('div-session-id') ?? '';
      if (!sessionId) {
        sessionId = Math.random().toString(36).slice(2) + Date.now().toString(36);
        sessionStorage.setItem('div-session-id', sessionId);
      }
    } catch {
      sessionId = '';
    }

    void fetch('/api/analytics/view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        siteId,
        path: window.location.pathname,
        referrer: document.referrer,
        sessionId,
      }),
    }).catch(() => undefined);
  }, [siteId]);

  const handleBooking = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    const booking: Booking = {
      id: `${Date.now()}`,
      businessName: draft.businessName,
      clientName: String(data.get('clientName') ?? '').trim(),
      phone: String(data.get('clientPhone') ?? '').trim(),
      service: String(data.get('service') ?? '').trim(),
      date: String(data.get('date') ?? ''),
      time: String(data.get('time') ?? ''),
      siteId,
    };

    if (!booking.clientName || !booking.phone) {
      setBookingMessage('Unesite ime i broj telefona.');
      return;
    }

    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(booking),
      });
      if (!res.ok) {
        setBookingMessage('Slanje trenutno nije moguće. Pozovite nas telefonom.');
        return;
      }
      setBookings((current) => [...current, booking]);
      setBookingMessage('Hvala! Zahtev je poslat — javićemo se radi potvrde.');
      form.reset();
    } catch {
      setBookingMessage('Slanje trenutno nije moguće. Pozovite nas telefonom.');
    }
  };

  const openCart = () => {
    setPaymentNotice('');
    setCartOpen(true);
  };

  return (
    <>
      <div data-site-root="">
        <SitePreview
          draft={draft}
          onBooking={handleBooking}
          bookingMessage={bookingMessage}
          bookings={bookings}
          variant="page"
          onAddToCart={addToCart}
        />
      </div>
      {toast && (
        <div key={toast.id} role="status" className="site-toast">
          <span aria-hidden="true" className="site-toast-check">✓</span>
          <span><strong>{toast.name}</strong> — dodato u korpu</span>
        </div>
      )}
      {draft.products.length > 0 && (
        <>
          <CartButton count={count} total={total} accent={draft.accentColor} onOpen={openCart} />
          <ShopCart
            draft={draft}
            slug={slug}
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            items={items}
            setQty={setQty}
            remove={remove}
            clear={clear}
            cardEnabled={cardEnabled}
            paymentNotice={paymentNotice}
          />
        </>
      )}
      <SiteEffects />
      <SiteApp slug={slug} name={draft.businessName} accent={draft.accentColor} />
    </>
  );
}
