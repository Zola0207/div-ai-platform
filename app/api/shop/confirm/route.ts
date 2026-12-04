import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { isServerSupabaseConfigured } from '@/lib/api-auth';
import { isStripeConfigured, stripe } from '@/lib/stripe';

// Povratak sa Stripe Checkout-a. Proveravamo kod Stripe-a da je sesija
// zaista plaćena — parametri iz adrese sami po sebi ništa ne dokazuju.
export async function POST(req: Request) {
  try {
    if (!isStripeConfigured()) {
      return NextResponse.json({ error: 'Plaćanje karticom nije podešeno.' }, { status: 503 });
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ error: 'Baza nije povezana.' }, { status: 503 });
    }

    let body: { sessionId?: string };
    try {
      body = (await req.json()) as { sessionId?: string };
    } catch {
      return NextResponse.json({ error: 'Neispravan zahtev.' }, { status: 400 });
    }
    const sessionId = (body.sessionId ?? '').trim();
    if (!sessionId.startsWith('cs_')) {
      return NextResponse.json({ error: 'Nepoznata sesija plaćanja.' }, { status: 400 });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      return NextResponse.json({ paid: false }, { status: 200 });
    }

    const admin = getSupabaseAdmin();
    const { data: order } = await admin
      .from('shop_orders')
      .select('id, order_number, paid')
      .eq('stripe_session_id', sessionId)
      .maybeSingle();

    if (!order) {
      return NextResponse.json({ error: 'Porudžbina nije pronađena.' }, { status: 404 });
    }

    if (!order.paid) {
      await admin
        .from('shop_orders')
        .update({ paid: true, paid_at: new Date().toISOString() })
        .eq('id', order.id);
    }

    return NextResponse.json({ paid: true, orderNumber: order.order_number });
  } catch (err) {
    console.error('Shop confirm error:', err);
    return NextResponse.json({ error: 'Plaćanje nije moguće proveriti.' }, { status: 500 });
  }
}
