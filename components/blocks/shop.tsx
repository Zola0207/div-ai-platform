'use client';

import { GalleryPlaceholder, SiteImage } from './site-image';
import { siteIconFor } from './site-icons';
import { accentOnDark, formatPrice, paletteOf, type Product, type SiteDraft } from './site-types';

// Katalog proizvoda. Isti blok koriste svi dizajni, pa je namerno miran:
// kartica, tanka linija, akcenat samo na ceni i dugmetu. `tone="dark"` je za
// dizajne sa tamnom podlogom.
export function ShopSection({
  draft,
  onAddToCart,
  className = '',
  containerClassName = '',
  tone = 'plain',
  columns = 3,
  eyebrow = 'Proizvodi',
  title = 'Iz naše ponude',
}: {
  draft: SiteDraft;
  onAddToCart?: (product: Product) => void;
  className?: string;
  containerClassName?: string;
  tone?: 'plain' | 'tint' | 'dark';
  columns?: 2 | 3 | 4;
  eyebrow?: string;
  title?: string;
}) {
  const products = Array.isArray(draft.products) ? draft.products : [];
  if (products.length === 0) return null;

  const p = paletteOf(draft.accentColor);
  const icon = siteIconFor(draft);
  const dark = tone === 'dark';
  const accent = dark ? accentOnDark(p.accent) : p.accent;
  const grid = columns === 2 ? 'sm:grid-cols-2' : columns === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2 lg:grid-cols-3';

  return <section
    id="site-products"
    className={className}
    style={tone === 'tint' ? { backgroundColor: p.tint } : undefined}
  >
    <div className={containerClassName}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.24em]" style={{ color: accent }}>{eyebrow}</p>
          <h2 className={`mt-1 text-xl font-black tracking-tight ${dark ? 'text-white' : 'text-slate-950'}`}>{title}</h2>
        </div>
        <p className={`text-[9px] font-bold uppercase tracking-[0.16em] ${dark ? 'text-white/30' : 'text-slate-400'}`}>
          {products.length === 1 ? '1 proizvod' : `${products.length} proizvoda`}
        </p>
      </div>

      <div className={`mt-5 grid grid-cols-1 gap-3 ${grid}`}>
        {products.map((product) => {
          const soldOut = product.inStock === false;
          const onRequest = !Number.isFinite(product.price) || product.price <= 0;
          return <article
            key={product.id}
            className={`group flex flex-col overflow-hidden rounded-xl border ${dark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-100 bg-white'}`}
          >
            <div className="relative aspect-square w-full overflow-hidden" style={{ backgroundColor: dark ? `${p.accent}14` : p.tint }}>
              <SiteImage
                src={product.imageUrl}
                alt={product.name}
                className={`h-full w-full object-cover transition duration-500 ${soldOut ? 'opacity-50 grayscale' : 'group-hover:scale-[1.03]'}`}
                fallback={<GalleryPlaceholder label={product.name} icon={icon} accent={p.accent} tone={dark ? 'dark' : 'light'} />}
              />
              {(product.badge || soldOut) && (
                <span
                  className="absolute left-2 top-2 rounded-full px-2 py-1 text-[8px] font-black uppercase tracking-[0.14em]"
                  style={{ backgroundColor: soldOut ? '#0f172a' : p.accent, color: soldOut ? '#ffffff' : p.onAccent }}
                >
                  {soldOut ? 'Rasprodato' : product.badge}
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col gap-1 p-3">
              <h3 className={`text-[12px] font-bold leading-5 ${dark ? 'text-white' : 'text-slate-900'}`}>{product.name}</h3>
              {product.description && <p className={`line-clamp-2 text-[10px] leading-4 ${dark ? 'text-white/45' : 'text-slate-500'}`}>{product.description}</p>}
              <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                <span className="text-[11px] font-black" style={{ color: accent }}>
                  {onRequest ? 'Po dogovoru' : formatPrice(product.price)}
                </span>
                {onAddToCart && !onRequest && (
                  <button
                    type="button"
                    disabled={soldOut}
                    onClick={() => onAddToCart(product)}
                    className="rounded-full px-2.5 py-1.5 text-[9px] font-black uppercase tracking-[0.12em] transition disabled:cursor-not-allowed disabled:opacity-40"
                    style={{ backgroundColor: p.accent, color: p.onAccent }}
                  >
                    {soldOut ? 'Nema' : 'U korpu'}
                  </button>
                )}
              </div>
            </div>
          </article>;
        })}
      </div>
    </div>
  </section>;
}
