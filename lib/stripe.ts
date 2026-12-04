import Stripe from 'stripe';

// Dodat rezervni string ('dummy_key') sprečava krah build-a ako Vercel još nema env varijablu
export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'dummy_key_for_build', {
  apiVersion: '2023-10-16' as Stripe.LatestApiVersion,
  typescript: true,
});

// Pravi ključ počinje sa sk_test_ ili sk_live_. Placeholder iz .env primera
// (npr. "sk_test_placeholder") namerno ne prolazi, da se kartice ne bi
// prikazivale kao dostupne kada plaćanje nije podešeno.
export function isStripeConfigured(): boolean {
  return /^sk_(test|live)_[A-Za-z0-9]{10,}/.test((process.env.STRIPE_SECRET_KEY ?? '').trim());
}
