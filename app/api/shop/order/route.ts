import { NextResponse } from 'next/server';
import { getApiAuth, isServerSupabaseConfigured } from '@/lib/api-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { isStripeConfigured, stripe } from '@/lib/stripe';
import { formatPrice, type Product } from '@/components/blocks/site-types';

// Porudžbina sa javnog sajta. Cene se NIKAD ne primaju iz pregledača — uvek
// se čitaju iz objavljenog nacrta, pa kupac ne može da plati manje nego što
// piše na sajtu.
type OrderInput = {
  slug?: string;
  items?: { id?: string; qty?: number }[];
  customer?: {
    name?: string;
    phone?: string;
    email?: string;
    address?: string;
    city?: string;
    postalCode?: string;
    note?: string;
  };
  paymentMethod?: string;
};

type OrderRow = {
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
  items: unknown;
  created_at: string;
};

const MAX_LINES = 30;
const MAX_QTY = 20;
const PAYMENT_METHODS = new Set(['pouzece', 'prenos', 'kartica']);
const STATUSES = ['Novo', 'U obradi', 'Poslato', 'Završeno', 'Otkazano'];

const MIGRATION_MESSAGE = 'Prodavnica još nije aktivirana — nedostaje tabela za porudžbine. Pokrenite SQL migraciju.';

function missingTable(error: { code?: string; message?: string } | null): boolean {
  return Boolean(error && (error.code === '42P01' || error.message?.includes('shop_orders')));
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

// Neispravan JSON ne sme da izgleda kao greška servera — vraćamo 400.
async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

function orderNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const random = Math.random().toString(36).toUpperCase().slice(2, 5);
  return `DIV-${stamp}${random}`;
}

function originOf(req: Request): string {
  const url = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host;
  const proto = req.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return `${proto}://${host}`;
}

export async function POST(req: Request) {
  try {
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ error: 'Prodavnica trenutno nije dostupna.' }, { status: 503 });
    }

    const body = await readJson<OrderInput>(req);
    if (!body) {
      return NextResponse.json({ error: 'Neispravan zahtev.' }, { status: 400 });
    }
    const slug = clean(body.slug, 80).toLowerCase();
    if (!slug) {
      return NextResponse.json({ error: 'Sajt nije prepoznat.' }, { status: 400 });
    }

    const admin = getSupabaseAdmin();
    const { data: site, error: siteError } = await admin
      .from('sites')
      .select('id, slug, draft')
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle();

    if (siteError || !site) {
      return NextResponse.json({ error: 'Sajt nije pronađen.' }, { status: 404 });
    }

    const draft = site.draft as { products?: Product[] } | null;
    const catalog = Array.isArray(draft?.products) ? draft.products : [];

    const wanted = Array.isArray(body.items) ? body.items.slice(0, MAX_LINES) : [];
    const lines = wanted.flatMap((item) => {
      const product = catalog.find((entry) => entry.id === item?.id);
      if (!product || product.inStock === false || !Number.isFinite(product.price) || product.price <= 0) return [];
      const qty = Math.min(MAX_QTY, Math.max(1, Math.round(Number(item?.qty) || 1)));
      return [{ product, qty, total: Math.round(product.price) * qty }];
    });

    if (lines.length === 0) {
      return NextResponse.json({ error: 'Izaberite bar jedan dostupan proizvod.' }, { status: 400 });
    }

    const customer = body.customer ?? {};
    const name = clean(customer.name, 120);
    const phone = clean(customer.phone, 40);
    const email = clean(customer.email, 160);
    const address = clean(customer.address, 200);
    const city = clean(customer.city, 80);
    const postalCode = clean(customer.postalCode, 20);
    const note = clean(customer.note, 600);

    if (!name || !phone || !address || !city) {
      return NextResponse.json({ error: 'Ime, telefon, adresa i mesto su obavezni.' }, { status: 400 });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return NextResponse.json({ error: 'Email adresa nije ispravna.' }, { status: 400 });
    }

    const method = PAYMENT_METHODS.has(body.paymentMethod ?? '') ? body.paymentMethod! : 'pouzece';
    if (method === 'kartica' && !isStripeConfigured()) {
      return NextResponse.json({ error: 'Plaćanje karticom još nije uključeno. Izaberite pouzeće ili uplatu na račun.' }, { status: 400 });
    }

    const total = lines.reduce((sum, line) => sum + line.total, 0);
    const items = lines.map((line) => ({
      id: line.product.id,
      name: line.product.name,
      price: Math.round(line.product.price),
      qty: line.qty,
      total: line.total,
      imageUrl: line.product.imageUrl ?? null,
    }));

    let number = orderNumber();
    let inserted: { id: string } | null = null;
    let lastError: { code?: string; message?: string } | null = null;

    // Sudar broja porudžbine je redak, ali moguć — probamo tri puta.
    for (let attempt = 0; attempt < 3 && !inserted; attempt += 1) {
      const { data, error } = await admin
        .from('shop_orders')
        .insert({
          site_id: site.id,
          order_number: number,
          customer_name: name,
          phone,
          email: email || null,
          address,
          city,
          postal_code: postalCode || null,
          note: note || null,
          payment_method: method,
          status: 'Novo',
          total,
          currency: 'RSD',
          items,
        })
        .select('id')
        .single();

      if (!error && data) {
        inserted = data as { id: string };
        break;
      }

      lastError = error;
      if (error?.code === '23505') {
        number = orderNumber();
        continue;
      }
      break;
    }

    if (!inserted) {
      if (missingTable(lastError)) {
        return NextResponse.json({ error: MIGRATION_MESSAGE, code: 'migration_required' }, { status: 503 });
      }
      console.error('Greška pri upisu porudžbine:', lastError);
      return NextResponse.json({ error: 'Porudžbinu nije moguće sačuvati.' }, { status: 500 });
    }

    // Kartica: pravimo Stripe Checkout i vraćamo link. Porudžbina već postoji,
    // pa je vidljiva vlasniku i ako kupac odustane od plaćanja.
    if (method === 'kartica') {
      try {
        const origin = originOf(req);
        const session = await stripe.checkout.sessions.create({
          mode: 'payment',
          customer_email: email || undefined,
          line_items: lines.map((line) => ({
            quantity: line.qty,
            price_data: {
              currency: 'rsd',
              unit_amount: Math.round(line.product.price) * 100,
              product_data: {
                name: line.product.name.slice(0, 120),
                ...(line.product.imageUrl ? { images: [line.product.imageUrl] } : {}),
              },
            },
          })),
          success_url: `${origin}/?placeno=${encodeURIComponent(number)}&sesija={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/?otkazano=1`,
          metadata: { orderNumber: number, siteId: site.id },
        });

        await admin.from('shop_orders').update({ stripe_session_id: session.id }).eq('id', inserted.id);
        return NextResponse.json({ orderNumber: number, total, paymentMethod: method, checkoutUrl: session.url });
      } catch (err) {
        console.error('Stripe greška:', err);
        return NextResponse.json({
          error: `Porudžbina je sačuvana (${number}), ali plaćanje karticom nije počelo. Izaberite pouzeće ili nas pozovite.`,
          orderNumber: number,
        }, { status: 502 });
      }
    }

    return NextResponse.json({ orderNumber: number, total, paymentMethod: method });
  } catch (err) {
    console.error('Shop order error:', err);
    return NextResponse.json({ error: 'Porudžbinu nije moguće poslati.' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ error: 'Baza nije povezana.' }, { status: 503 });
    }

    const auth = await getApiAuth(req);
    if (!auth.user) {
      return NextResponse.json({ error: 'Prijavite se da vidite porudžbine.' }, { status: 401 });
    }

    const admin = getSupabaseAdmin();
    const { data: sites, error: sitesError } = await admin
      .from('sites')
      .select('id, name, slug')
      .eq('owner_id', auth.user.id);

    if (sitesError) {
      return NextResponse.json({ error: 'Sajtovi nisu mogli da se učitaju.' }, { status: 500 });
    }

    const ids = (sites ?? []).map((site) => site.id);
    if (ids.length === 0) return NextResponse.json({ orders: [] });

    const { data, error } = await admin
      .from('shop_orders')
      .select('*')
      .in('site_id', ids)
      .order('created_at', { ascending: false })
      .limit(200);

    if (missingTable(error)) {
      return NextResponse.json({ error: MIGRATION_MESSAGE, code: 'migration_required' }, { status: 503 });
    }
    if (error) {
      console.error('Greška pri čitanju porudžbina:', error);
      return NextResponse.json({ error: 'Porudžbine nisu mogle da se učitaju.' }, { status: 500 });
    }

    const siteById = new Map((sites ?? []).map((site) => [site.id, site]));
    const orders = ((data ?? []) as OrderRow[]).map((row) => ({
      ...row,
      siteName: siteById.get((row as OrderRow & { site_id: string }).site_id)?.name ?? '',
      siteSlug: siteById.get((row as OrderRow & { site_id: string }).site_id)?.slug ?? '',
      itemsLabel: Array.isArray(row.items)
        ? (row.items as { name?: string; qty?: number }[]).map((item) => `${item.qty ?? 1}× ${item.name ?? 'Proizvod'}`).join(', ')
        : '',
      totalLabel: formatPrice(row.total),
    }));

    return NextResponse.json({ orders });
  } catch (err) {
    console.error('Shop orders GET error:', err);
    return NextResponse.json({ error: 'Porudžbine nisu mogle da se učitaju.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ error: 'Baza nije povezana.' }, { status: 503 });
    }

    const auth = await getApiAuth(req);
    if (!auth.user) {
      return NextResponse.json({ error: 'Prijavite se.' }, { status: 401 });
    }

    const body = (await req.json()) as { id?: string; status?: string };
    const id = clean(body.id, 60);
    const status = clean(body.status, 20);

    if (!id || !STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Nepoznata izmena porudžbine.' }, { status: 400 });
    }

    const admin = getSupabaseAdmin();
    const { data: order } = await admin
      .from('shop_orders')
      .select('id, site_id')
      .eq('id', id)
      .maybeSingle();
    if (!order) {
      return NextResponse.json({ error: 'Porudžbina nije pronađena.' }, { status: 404 });
    }

    const { data: site } = await admin
      .from('sites')
      .select('id')
      .eq('id', order.site_id)
      .eq('owner_id', auth.user.id)
      .maybeSingle();
    if (!site) {
      return NextResponse.json({ error: 'Porudžbina nije na vašem nalogu.' }, { status: 403 });
    }

    const { error } = await admin.from('shop_orders').update({ status }).eq('id', id);
    if (error) {
      return NextResponse.json({ error: 'Status nije moguće sačuvati.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, status });
  } catch (err) {
    console.error('Shop orders PATCH error:', err);
    return NextResponse.json({ error: 'Status nije moguće sačuvati.' }, { status: 500 });
  }
}
