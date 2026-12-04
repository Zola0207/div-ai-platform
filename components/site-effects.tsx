'use client';

import { useEffect, useState } from 'react';

type Shot = { src: string; alt: string };

// Efekti javnog sajta. Sve se dodaje posle montiranja, pa bez JavaScripta
// sadržaj ostaje vidljiv. Ako korisnik traži manje animacija, ništa se ne
// pokreće — poštujemo `prefers-reduced-motion`.
export default function SiteEffects() {
  const [shot, setShot] = useState<Shot | null>(null);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-site-root]');
    if (!root) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Lepljiva zaglavlja dobijaju senku tek kada strana krene da se skroluje.
    const header = root.querySelector<HTMLElement>('[data-site-header]');
    const onScroll = () => {
      if (header) header.classList.toggle('is-scrolled', window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    let reveal: IntersectionObserver | undefined;
    let nav: IntersectionObserver | undefined;

    if (!reduced) {
      // Prva sekcija (naslovna) je odmah vidljiva; ostale se pojavljuju
      // blago odozdo kada uđu u vidno polje.
      const sections = Array.from(root.querySelectorAll<HTMLElement>('section')).slice(1);
      sections.forEach((section) => section.classList.add('site-reveal'));
      reveal = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          reveal?.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
      sections.forEach((section) => reveal?.observe(section));
    }

    // Aktivna stavka u navigaciji prati sekciju koja je trenutno na ekranu.
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-site-header] nav a[href^="#"]'));
    if (links.length > 0) {
      const byId = new Map(links.map((link) => [(link.getAttribute('href') ?? '').slice(1), link]));
      const sections = Array.from(root.querySelectorAll<HTMLElement>('section[id]'));
      nav = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          links.forEach((link) => link.classList.remove('site-nav-active'));
          byId.get(entry.target.id)?.classList.add('site-nav-active');
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      sections.forEach((section) => nav?.observe(section));
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      reveal?.disconnect();
      nav?.disconnect();
    };
  }, []);

  // Galerija: klik na fotografiju otvara uvećani prikaz.
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-site-root]');
    if (!root) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const image = target?.closest?.('[data-site-gallery] img') as HTMLImageElement | null;
      if (!image?.src) return;
      event.preventDefault();
      setShot({ src: image.currentSrc || image.src, alt: image.alt });
    };

    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, []);

  // Esc zatvara prikaz, a strana ispod ne skroluje dok je prikaz otvoren.
  useEffect(() => {
    if (!shot) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShot(null);
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [shot]);

  if (!shot) return null;

  return (
    <div className="site-lightbox" role="dialog" aria-modal="true" aria-label="Uvećana fotografija">
      <button type="button" aria-label="Zatvori uvećanu fotografiju" className="site-lightbox-backdrop" onClick={() => setShot(null)} />
      <figure className="site-lightbox-body">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shot.src} alt={shot.alt} />
        {shot.alt && <figcaption>{shot.alt}</figcaption>}
      </figure>
      <button type="button" className="site-lightbox-close" onClick={() => setShot(null)}>Zatvori</button>
    </div>
  );
}
