'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { getSupabaseClient } from '@/lib/supabase';
import { PLANS, planName, siteLimitForPlan } from '@/lib/plans';
import type { AiSiteContent } from '@/lib/ai';
import { SitePreview, LAYOUTS, type LayoutId } from '@/components/site-preview';
import LeadsPanel, { type LeadItem } from '@/components/leads-panel';
import OrdersPanel from '@/components/orders-panel';
import AnalyticsPanel from '@/components/analytics-panel';
import type { SiteRecord } from '@/lib/sites';
import { isBrokenImageUrl } from '@/lib/image-urls';
import { siteUrl, isSiteDomainConfigured } from '@/lib/site-url';
import { SiteIcon, categoryIcon, siteIconFor, type SiteIconName } from '@/components/blocks/site-icons';
import AccountScreen from './account-screen';
import AuthScreen from './auth-screen';
import PricingScreen from './pricing-screen';

type BookingType = 'appointment' | 'reservation' | 'group' | 'consultation' | 'quote';
type BlockId = 'hero' | 'about' | 'services' | 'products' | 'gallery' | 'reviews' | 'faq' | 'hours' | 'booking' | 'map' | 'contact';
type CategoryId = 'beauty' | 'auto' | 'hospitality' | 'health' | 'fitness' | 'education' | 'home' | 'professional' | 'retail' | 'other';
type Screen = 'home' | 'editor' | 'bookings' | 'orders' | 'analytics' | 'pricing' | 'auth' | 'account';

type Service = {
  name: string;
  description: string;
  price: string;
  durationMinutes?: number;
  durationDays?: number;
};

type Review = {
  name: string;
  text: string;
  rating: number;
};

type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  badge?: string;
  inStock?: boolean;
};

type Faq = {
  question: string;
  answer: string;
};

type GalleryItem = {
  label: string;
  emoji: string;
  imageUrl?: string;
};

type DayAvailability = {
  open: boolean;
  start: string;
  end: string;
};

type Availability = {
  week: DayAvailability[];
  slotMinutes: number;
  bufferMinutes: number;
  blockedDates: string[];
};

type SiteDraft = {
  templateId: string;
  categoryId: CategoryId;
  bookingType: BookingType;
  icon: string;
  businessName: string;
  businessType?: string;
  logoUrl?: string;
  heroImageUrl?: string;
  slug: string;
  tagline: string;
  description: string;
  phone: string;
  email: string;
  address: string;
  hours: {
    weekdays: string;
    saturday: string;
    sunday: string;
  };
  accentColor: string;
  layoutId?: LayoutId;
  services: Service[];
  products: Product[];
  reviews: Review[];
  faq: Faq[];
  gallery: GalleryItem[];
  availability: Availability;
  visibleBlocks: BlockId[];
};

type Booking = {
  id: string;
  businessName: string;
  clientName: string;
  phone: string;
  service: string;
  date: string;
  time: string;
  siteId?: string | null;
  status: string;
  note: string;
};

type LeadRow = {
  id: string;
  business_name: string | null;
  client_name: string;
  phone: string;
  service: string | null;
  preferred_date: string | null;
  preferred_time: string | null;
  status?: string | null;
  note?: string | null;
};

function mapLead(row: LeadRow): Booking {
  return {
    id: row.id,
    businessName: row.business_name ?? '',
    clientName: row.client_name ?? '',
    phone: row.phone ?? '',
    service: row.service ?? '',
    date: row.preferred_date ?? '',
    time: row.preferred_time ?? '',
    status: row.status || 'Novo',
    note: row.note ?? '',
  };
}

const DRAFT_KEY = 'div-site-draft-v1';
const BOOKINGS_KEY = 'div-demo-bookings-v1';

const bookingTypes: { id: BookingType; label: string }[] = [
  { id: 'appointment', label: 'Zakazivanje termina' },
  { id: 'reservation', label: 'Rezervacija (sto, soba, teren)' },
  { id: 'group', label: 'Grupni termin / čas' },
  { id: 'consultation', label: 'Konsultacija / poziv' },
  { id: 'quote', label: 'Upit za ponudu' },
];

const categories: { id: CategoryId; label: string; icon: string }[] = [
  { id: 'beauty', label: 'Lepota i nega', icon: '✂️' },
  { id: 'auto', label: 'Auto i moto', icon: '🔧' },
  { id: 'hospitality', label: 'Ugostiteljstvo', icon: '🍽️' },
  { id: 'health', label: 'Zdravlje', icon: '🩺' },
  { id: 'fitness', label: 'Sport i fitnes', icon: '💪' },
  { id: 'education', label: 'Edukacija', icon: '📚' },
  { id: 'home', label: 'Usluge u kući', icon: '🏠' },
  { id: 'professional', label: 'Profesionalne usluge', icon: '💼' },
  { id: 'retail', label: 'Prodavnice i zanat', icon: '🛍️' },
  { id: 'other', label: 'Druga delatnost', icon: '✨' },
];

// Izdvojeni šabloni na početnoj: po jedan iz svake glavne delatnosti, da se
// odmah vidi raznolikost bez zida od 60 kartica.
const FEATURED_TEMPLATES = [
  'salon',
  'mechanic',
  'restaurant',
  'dentist',
  'gym',
  'accounting',
  'clothes',
  'electrician',
];

const blockOptions: { id: BlockId; label: string; description: string }[] = [
  { id: 'hero', label: 'Naslovna sekcija', description: 'Prvi utisak i glavno dugme' },
  { id: 'about', label: 'O nama', description: 'Kratko predstavljanje biznisa' },
  { id: 'services', label: 'Usluge i cene', description: 'Ponuda koju klijenti pregledaju' },
  { id: 'products', label: 'Proizvodi (prodavnica)', description: 'Katalog sa korpom i poručivanjem' },
  { id: 'gallery', label: 'Galerija', description: 'Prostor za fotografije radova' },
  { id: 'reviews', label: 'Recenzije', description: 'Utisci zadovoljnih klijenata' },
  { id: 'faq', label: 'Česta pitanja', description: 'Odgovori koji smanjuju pozive' },
  { id: 'hours', label: 'Radno vreme', description: 'Kada ste dostupni' },
  { id: 'booking', label: 'Zakazivanje / upit', description: 'Forma za nove klijente' },
  { id: 'map', label: 'Mapa i lokacija', description: 'Google mapa sa adresom' },
  { id: 'contact', label: 'Kontakt', description: 'Telefon, email i adresa' },
];

const DEFAULT_HOURS = { weekdays: '09:00 – 17:00', saturday: '09:00 – 14:00', sunday: 'Zatvoreno' };
const DEFAULT_BLOCKS: BlockId[] = ['hero', 'about', 'services', 'gallery', 'reviews', 'faq', 'hours', 'booking', 'contact'];
const WEEKDAY_LABELS = ['Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub', 'Ned'];
const WEEKDAY_FULL = ['Ponedeljak', 'Utorak', 'Sreda', 'Četvrtak', 'Petak', 'Subota', 'Nedelja'];
const SLOT_OPTIONS = [15, 30, 45, 60, 90, 120];
const BUFFER_OPTIONS = [0, 5, 10, 15, 30];

const DEFAULT_AVAILABILITY: Availability = {
  week: [
    { open: true, start: '09:00', end: '17:00' },
    { open: true, start: '09:00', end: '17:00' },
    { open: true, start: '09:00', end: '17:00' },
    { open: true, start: '09:00', end: '17:00' },
    { open: true, start: '09:00', end: '17:00' },
    { open: true, start: '09:00', end: '14:00' },
    { open: false, start: '10:00', end: '14:00' },
  ],
  slotMinutes: 30,
  bufferMinutes: 10,
  blockedDates: [],
};

function cloneAvailability(availability: Availability): Availability {
  return {
    week: availability.week.map((day) => ({ ...day })),
    slotMinutes: availability.slotMinutes,
    bufferMinutes: availability.bufferMinutes,
    blockedDates: [...availability.blockedDates],
  };
}

function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function weekdayIndexOf(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function buildIcs(draft: SiteDraft): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const today = new Date();
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DiV.ai//Booking Calendar//SR',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(draft.businessName || 'Kalendar')}`,
  ];

  for (let offset = 0; offset < 90; offset += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const iso = toISODate(date);
    if (draft.availability.blockedDates.includes(iso)) continue;
    const day = draft.availability.week[weekdayIndexOf(date)];
    if (!day?.open) continue;
    const dayKey = iso.replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${draft.slug || 'div'}-${iso}@div.ai`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${dayKey}T${day.start.replace(':', '')}00`,
      `DTEND:${dayKey}T${day.end.replace(':', '')}00`,
      `SUMMARY:${escapeIcsText(draft.businessName || 'Radno vreme')} – radno vreme`,
      `LOCATION:${escapeIcsText(draft.address)}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function downloadIcs(draft: SiteDraft) {
  const blob = new Blob([buildIcs(draft)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${draft.slug || 'kalendar'}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

type PresetSeed = {
  id: string;
  name: string;
  categoryId: CategoryId;
  icon: string;
  businessName: string;
  slug: string;
  tagline: string;
  description: string;
  phone: string;
  email: string;
  address: string;
  accentColor: string;
  bookingType: BookingType;
  layout?: LayoutId;
  services: Service[];
  products?: Product[];
  reviews?: Review[];
  faq?: Faq[];
  gallery?: GalleryItem[];
  hours?: { weekdays: string; saturday: string; sunday: string };
  availability?: Availability;
  blocks?: BlockId[];
};

const basePresets: PresetSeed[] = [
  // — Lepota i nega —
  {
    id: 'salon', name: 'Frizerski salon', categoryId: 'beauty', icon: '✂️',
    businessName: 'Studio Lena', slug: 'studio-lena',
    tagline: 'Vreme je da zablistate.',
    description: 'Frizerski studio u kom se dobra energija susreće sa negom i stilom. Zakažite svoj termin i prepustite se našem timu.',
    phone: '+381 60 123 4567', email: 'zdravo@studiolena.rs', address: 'Bulevar oslobođenja 12, Beograd',
    accentColor: '#b45365', bookingType: 'appointment',
    services: [
      { name: 'Šišanje i feniranje', description: 'Konsultacija, šišanje i završno stilizovanje.', price: 'od 2.000 RSD' },
      { name: 'Farbanje', description: 'Boja prilagođena vašem stilu i tipu kose.', price: 'od 4.500 RSD' },
      { name: 'Svečana frizura', description: 'Frizura za posebne prilike i važne trenutke.', price: 'od 3.500 RSD' },
    ],
    hours: { weekdays: '09:00 – 19:00', saturday: '09:00 – 15:00', sunday: 'Zatvoreno' },
  },
  {
    id: 'beauty-salon', name: 'Kozmetički studio', categoryId: 'beauty', icon: '💅',
    layout: 'booking',
    businessName: 'Glow Studio', slug: 'glow-studio',
    tagline: 'Nega koja se vidi i oseća.',
    description: 'Profesionalna nega lica i tela u opuštajućem ambijentu, sa posvećenošću svakom klijentu.',
    phone: '+381 60 321 6540', email: 'zdravo@glowstudio.rs', address: 'Knez Mihailova 20, Beograd',
    accentColor: '#c2417d', bookingType: 'appointment',
    services: [
      { name: 'Tretman lica', description: 'Dubinsko čišćenje i hidratacija kože.', price: 'od 3.000 RSD' },
      { name: 'Manikir i pedikir', description: 'Negovani nokti i relaksirajući tretman.', price: 'od 2.500 RSD' },
      { name: 'Depilacija', description: 'Brz i nežan tretman za glatku kožu.', price: 'od 1.500 RSD' },
    ],
  },
  // — Auto i moto —
  {
    id: 'mechanic', name: 'Auto servis', categoryId: 'auto', icon: '🔧',
    layout: 'utility',
    businessName: 'Auto servis Jovanović', slug: 'auto-servis-jovanovic',
    tagline: 'Pouzdana usluga. Siguran put.',
    description: 'Vaš automobil je u sigurnim rukama. Radimo dijagnostiku, redovno održavanje i popravke uz jasnu procenu.',
    phone: '+381 64 222 3344', email: 'servis@jovanovic.rs', address: 'Industrijska 8, Novi Sad',
    accentColor: '#d97706', bookingType: 'quote',
    services: [
      { name: 'Mali servis', description: 'Zamena ulja i filtera uz pregled vozila.', price: 'od 6.000 RSD' },
      { name: 'Dijagnostika', description: 'Očitavanje grešaka i procena potrebnih radova.', price: 'od 2.500 RSD' },
      { name: 'Kočioni sistem', description: 'Provera i zamena diskova i kočionih pločica.', price: 'po proceni' },
    ],
  },
  {
    id: 'car-wash', name: 'Autopraonica', categoryId: 'auto', icon: '🚗',
    layout: 'utility',
    businessName: 'Shine Auto Spa', slug: 'shine-auto-spa',
    tagline: 'Sjaj koji traje.',
    description: 'Temeljno pranje i detaljno čišćenje vozila, od spoljašnjeg sjaja do unutrašnjosti.',
    phone: '+381 63 555 7788', email: 'info@shineauto.rs', address: 'Bulevar Evrope 5, Novi Sad',
    accentColor: '#0e7490', bookingType: 'appointment',
    services: [
      { name: 'Spoljašnje pranje', description: 'Pranje, sušenje i sjaj karoserije.', price: 'od 800 RSD' },
      { name: 'Dubinsko čišćenje', description: 'Detaljno čišćenje enterijera i sedišta.', price: 'od 5.000 RSD' },
      { name: 'Poliranje', description: 'Uklanjanje sitnih ogrebotina i vraćanje sjaja.', price: 'od 8.000 RSD' },
    ],
  },
  // — Ugostiteljstvo —
  {
    id: 'restaurant', name: 'Restoran', categoryId: 'hospitality', icon: '🍽️',
    layout: 'premium',
    businessName: 'Restoran Kod Marka', slug: 'restoran-kod-marka',
    tagline: 'Ukusi koje pamte.',
    description: 'Domaća kuhinja od svežih namirnica i ljubazna usluga, u srcu grada. Rezervišite sto i uživajte.',
    phone: '+381 11 234 5678', email: 'rezervacije@kodmarka.rs', address: 'Skadarska 14, Beograd',
    accentColor: '#b45309', bookingType: 'reservation',
    services: [
      { name: 'Ručak', description: 'Dnevni meni i à la carte jela.', price: 'od 1.200 RSD' },
      { name: 'Večera', description: 'Poseban ambijent i sezonska jela.', price: 'od 1.800 RSD' },
      { name: 'Proslave', description: 'Organizacija rođendana i poslovnih ručkova.', price: 'po dogovoru' },
    ],
    blocks: ['hero', 'about', 'services', 'gallery', 'reviews', 'faq', 'hours', 'booking', 'map', 'contact'],
    hours: { weekdays: '12:00 – 23:00', saturday: '12:00 – 23:00', sunday: '12:00 – 22:00' },
    availability: {
      week: [
        { open: false, start: '12:00', end: '23:00' },
        { open: true, start: '12:00', end: '23:00' },
        { open: true, start: '12:00', end: '23:00' },
        { open: true, start: '12:00', end: '23:00' },
        { open: true, start: '12:00', end: '23:00' },
        { open: true, start: '12:00', end: '23:00' },
        { open: true, start: '12:00', end: '22:00' },
      ],
      slotMinutes: 30,
      bufferMinutes: 0,
      blockedDates: [],
    },
  },
  {
    id: 'cafe', name: 'Kafić / pekara', categoryId: 'hospitality', icon: '☕',
    layout: 'premium',
    businessName: 'Kafeterija Kutak', slug: 'kafeterija-kutak',
    tagline: 'Vaš omiljeni kutak za kafu.',
    description: 'Kvalitetna kafa, sveže pecivo i prijatna atmosfera za posao ili druženje.',
    phone: '+381 60 111 2233', email: 'zdravo@kutak.rs', address: 'Njegoševa 3, Beograd',
    accentColor: '#92400e', bookingType: 'reservation',
    services: [
      { name: 'Espresso bar', description: 'Kafa iz cele palete zrna.', price: 'od 250 RSD' },
      { name: 'Doručak', description: 'Sveže pecivo, sendviči i kaše.', price: 'od 450 RSD' },
      { name: 'Slatka ponuda', description: 'Kolači i poslastice svakog dana.', price: 'od 350 RSD' },
    ],
  },
  // — Zdravlje —
  {
    id: 'dentist', name: 'Stomatološka ordinacija', categoryId: 'health', icon: '🦷',
    layout: 'booking',
    businessName: 'Dental Care', slug: 'dental-care',
    tagline: 'Zdrav osmeh, bez bola.',
    description: 'Moderna ordinacija sa posvećenim timom i najnovijom opremom za celu porodicu.',
    phone: '+381 11 987 6543', email: 'zakazivanje@dentalcare.rs', address: 'Bulevar kralja Aleksandra 40, Beograd',
    accentColor: '#0891b2', bookingType: 'appointment',
    services: [
      { name: 'Pregled i konsultacija', description: 'Kompletan stomatološki pregled.', price: 'od 1.500 RSD' },
      { name: 'Popravka zuba', description: 'Plombe i estetske ispune.', price: 'od 3.000 RSD' },
      { name: 'Izbeljivanje', description: 'Bezbedno izbeljivanje osmeha.', price: 'od 15.000 RSD' },
    ],
  },
  {
    id: 'physio', name: 'Fizioterapeut', categoryId: 'health', icon: '🩺',
    layout: 'booking',
    businessName: 'Fizio Centar', slug: 'fizio-centar',
    tagline: 'Pokrenite telo ponovo.',
    description: 'Individualna terapija i vežbe za oporavak, oslobađanje od bola i bolju pokretljivost.',
    phone: '+381 60 444 5566', email: 'zakazivanje@fizio.rs', address: 'Vojvode Stepe 100, Beograd',
    accentColor: '#16a34a', bookingType: 'appointment',
    services: [
      { name: 'Prvi pregled', description: 'Procena stanja i plan terapije.', price: 'od 2.000 RSD' },
      { name: 'Manualna terapija', description: 'Terapija za smanjenje bola i napetosti.', price: 'od 2.500 RSD' },
      { name: 'Rehabilitacija', description: 'Program vežbi nakon povrede.', price: 'od 3.000 RSD' },
    ],
  },
  // — Sport i fitnes —
  {
    id: 'gym', name: 'Teretana', categoryId: 'fitness', icon: '💪',
    layout: 'bold',
    businessName: 'Iron Gym', slug: 'iron-gym',
    tagline: 'Snaga. Disciplina. Rezultat.',
    description: 'Moderni sprave, grupni treninzi i stručno vođenje za svaki nivo spremnosti.',
    phone: '+381 64 777 8899', email: 'info@irongym.rs', address: 'Jurija Gagarina 50, Novi Beograd',
    accentColor: '#ea580c', bookingType: 'group',
    services: [
      { name: 'Grupni trening', description: 'Kružni trening uz instruktora.', price: 'od 700 RSD' },
      { name: 'Mesečna članarina', description: 'Neograničen pristup teretani.', price: '3.500 RSD' },
      { name: 'Personalni plan', description: 'Individualni program vežbanja.', price: 'od 5.000 RSD' },
    ],
  },
  {
    id: 'pt', name: 'Personalni trener', categoryId: 'fitness', icon: '🏋️',
    layout: 'bold',
    businessName: 'Trener Nikola', slug: 'trener-nikola',
    tagline: 'Vaš plan. Vaš tempo. Vaši rezultati.',
    description: 'Individualni treninzi prilagođeni vašim ciljevima, na terenu ili online.',
    phone: '+381 63 888 9900', email: 'nikola@trening.rs', address: 'Online / teren po dogovoru',
    accentColor: '#7c3aed', bookingType: 'consultation',
    services: [
      { name: 'Uvodna konsultacija', description: 'Procena forme i definisanje ciljeva.', price: 'Besplatno' },
      { name: 'Individualni trening', description: 'Trening 1-na-1 po vašoj meri.', price: 'od 2.500 RSD' },
      { name: 'Plan ishrane', description: 'Nutritivni plan uz trening.', price: 'od 4.000 RSD' },
    ],
  },
  // — Edukacija —
  {
    id: 'language', name: 'Škola jezika', categoryId: 'education', icon: '📚',
    layout: 'editorial',
    businessName: 'Lingua Centar', slug: 'lingua-centar',
    tagline: 'Novi jezik, nove mogućnosti.',
    description: 'Kursevi stranih jezika za sve uzraste i nivoe, u malim grupama i sa sertifikovanim predavačima.',
    phone: '+381 11 555 6677', email: 'upis@lingua.rs', address: 'Kralja Milana 8, Beograd',
    accentColor: '#2563eb', bookingType: 'group',
    services: [
      { name: 'Grupni kurs', description: 'Rad u malim grupama, 2x nedeljno.', price: 'od 8.000 RSD/mes' },
      { name: 'Individualni čas', description: 'Prilagođen tempo i gradivo.', price: 'od 1.800 RSD' },
      { name: 'Priprema za sertifikat', description: 'Priprema za međunarodne ispite.', price: 'po dogovoru' },
    ],
  },
  // — Usluge u kući —
  {
    id: 'painter', name: 'Molerske usluge', categoryId: 'home', icon: '🖌️',
    layout: 'utility',
    businessName: 'Moler Pera', slug: 'moler-pera',
    tagline: 'Zidovi koji menjaju prostor.',
    description: 'Krečenje, gletovanje i moleraj stanova i poslovnih prostora, uz uredan rad i fer cenu.',
    phone: '+381 62 123 0000', email: 'pera@moleraj.rs', address: 'Pokriva Beograd',
    accentColor: '#dc2626', bookingType: 'quote',
    services: [
      { name: 'Krečenje stana', description: 'Priprema, gletovanje i krečenje.', price: 'po proceni' },
      { name: 'Gletovanje', description: 'Ravnanje zidova pre bojenja.', price: 'po proceni' },
      { name: 'Fasade', description: 'Krečenje spoljašnjih površina.', price: 'po proceni' },
    ],
  },
  {
    id: 'electrician', name: 'Električar', categoryId: 'home', icon: '💡',
    layout: 'utility',
    businessName: 'Elektro Tim', slug: 'elektro-tim',
    tagline: 'Sigurna struja, bez brige.',
    description: 'Hitne intervencije, instalacije i popravke uz licenciran tim i garanciju na rad.',
    phone: '+381 61 999 1122', email: 'servis@elektrotim.rs', address: 'Pokriva Novi Sad',
    accentColor: '#ca8a04', bookingType: 'quote',
    services: [
      { name: 'Hitna intervencija', description: 'Brza popravka kvarova.', price: 'po pozivu' },
      { name: 'Nove instalacije', description: 'Uvođenje struje i rasvete.', price: 'po proceni' },
      { name: 'Rekonstrukcija', description: 'Zamena starih instalacija.', price: 'po proceni' },
    ],
  },
  // — Profesionalne usluge —
  {
    id: 'accounting', name: 'Knjigovodstvena agencija', categoryId: 'professional', icon: '💼',
    layout: 'editorial',
    businessName: 'Biro Knjigovodstvo', slug: 'biro-knjigovodstvo',
    tagline: 'Vaše finansije, naš posao.',
    description: 'Vođenje knjiga, obračun zarada i poresko savetovanje za preduzetnike i firme.',
    phone: '+381 11 333 4455', email: 'kancelarija@biro.rs', address: 'Terazije 5, Beograd',
    accentColor: '#4f46e5', bookingType: 'consultation',
    services: [
      { name: 'Vođenje knjiga', description: 'Mesečno knjigovodstvo.', price: 'od 12.000 RSD/mes' },
      { name: 'Obračun zarada', description: 'Plate i doprinosi zaposlenih.', price: 'po dogovoru' },
      { name: 'Poresko savetovanje', description: 'Optimizacija i priprema prijava.', price: 'po dogovoru' },
    ],
  },
  // — Prodavnice i zanat —
  {
    id: 'florist', name: 'Cvećara', categoryId: 'retail', icon: '💐',
    layout: 'portfolio',
    businessName: 'Cvećara Iris', slug: 'cvecara-iris',
    tagline: 'Cveće za svaku priliku.',
    description: 'Sveže cveće, buketi po meri i dostava na teritoriji grada istog dana.',
    phone: '+381 60 222 3333', email: 'narudzbine@iris.rs', address: 'Nemanjina 9, Beograd',
    accentColor: '#db2777', bookingType: 'quote',
    services: [
      { name: 'Buketi po meri', description: 'Personalizovani aranžmani.', price: 'od 1.500 RSD' },
      { name: 'Venci i aranžmani', description: 'Za proslave i poslovne prostore.', price: 'po dogovoru' },
      { name: 'Dostava', description: 'Isporuka istog dana.', price: 'od 500 RSD' },
    ],
  },
];

// Skraćeni zapis za šablone kojima ne treba ručno pisati sva polja.
type CompactPreset = {
  id: string;
  name: string;
  category: CategoryId;
  icon: string;
  businessName: string;
  slug: string;
  tagline: string;
  description: string;
  color: string;
  booking: BookingType;
  layout?: LayoutId;
  services: [string, string, string][];
  products?: [string, string, number][];
  blocks?: BlockId[];
};

function compactPreset(input: CompactPreset): PresetSeed {
  return {
    id: input.id,
    name: input.name,
    categoryId: input.category,
    icon: input.icon,
    businessName: input.businessName,
    slug: input.slug,
    tagline: input.tagline,
    description: input.description,
    phone: '+381 60 000 0000',
    email: `info@${input.slug.replace(/-/g, '')}.rs`,
    address: 'Beograd, Srbija',
    accentColor: input.color,
    bookingType: input.booking,
    layout: input.layout,
    services: input.services.map(([name, description, price]) => ({ name, description, price })),
    products: (input.products ?? []).map(([name, description, price], index) => ({
      id: `${input.id}-p${index + 1}`,
      name,
      description,
      price,
      inStock: true,
    })),
    blocks: input.blocks,
  };
}

const extraPresets: PresetSeed[] = [
  // — Lepota i nega —
  compactPreset({
    id: 'nails', name: 'Manikir i pedikir', category: 'beauty', icon: '💅',
    layout: 'portfolio',
    businessName: 'Nokti Studio', slug: 'nokti-studio',
    tagline: 'Uredni nokti, svakog dana.',
    description: 'Manikir, pedikir i gel lak u prijatnom ambijentu, uz pažljivu negu i sterilne alate.',
    color: '#db2777', booking: 'appointment',
    services: [
      ['Manikir', 'Oblikovanje, nega zanoktica i lak po želji.', 'od 1.800 RSD'],
      ['Pedikir', 'Kompletna nega stopala i noktiju.', 'od 2.200 RSD'],
      ['Gel lak', 'Dugotrajna boja koja traje nedeljama.', 'od 2.500 RSD'],
    ],
  }),
  compactPreset({
    id: 'lashes', name: 'Trepavice i obrve', category: 'beauty', icon: '👁️',
    layout: 'booking',
    businessName: 'Lash Room', slug: 'lash-room',
    tagline: 'Pogled koji govori.',
    description: 'Nadogradnja trepavica i oblikovanje obrva prilagođeno vašem licu i stilu.',
    color: '#7c3aed', booking: 'appointment',
    services: [
      ['Nadogradnja trepavica', 'Klasična, hibridna ili volume tehnika.', 'od 4.000 RSD'],
      ['Laminacija obrva', 'Oblikovanje i bojenje obrva.', 'od 2.000 RSD'],
      ['Korekcija', 'Održavanje i dopuna postojećih trepavica.', 'od 2.500 RSD'],
    ],
  }),
  compactPreset({
    id: 'massage', name: 'Masaža i relax', category: 'beauty', icon: '🌿',
    layout: 'booking',
    businessName: 'Relax Centar', slug: 'relax-centar',
    tagline: 'Predah koji vam treba.',
    description: 'Terapeutske i relaks masaže koje otklanjaju napetost i vraćaju energiju.',
    color: '#0d9488', booking: 'appointment',
    services: [
      ['Terapeutska masaža', 'Ciljano tretiranje bolnih tačaka.', 'od 3.500 RSD'],
      ['Aroma masaža', 'Relaksacija uz eterična ulja.', 'od 3.000 RSD'],
      ['Sportska masaža', 'Priprema i oporavak mišića.', 'od 4.000 RSD'],
    ],
  }),
  compactPreset({
    id: 'tattoo', name: 'Tetovaža i pirsing', category: 'beauty', icon: '🖋️',
    layout: 'bold',
    businessName: 'Ink Studio', slug: 'ink-studio',
    tagline: 'Umretnost na koži.',
    description: 'Autorske tetovaže i pirsing, uz stroge higijenske standarde i konsultaciju pre svake izrade.',
    color: '#1f2937', booking: 'appointment',
    services: [
      ['Konsultacija i skica', 'Dogovor o motivu, veličini i ceni.', 'besplatno'],
      ['Izrada tetovaže', 'Rad po dogovorenoj skici.', 'od 8.000 RSD'],
      ['Pirsing', 'Ušne i nosne mindjuše uz sterilnu opremu.', 'od 3.000 RSD'],
    ],
  }),
  compactPreset({
    id: 'pet-grooming', name: 'Frizer za pse', category: 'beauty', icon: '🐕',
    layout: 'booking',
    businessName: 'Pet Grooming', slug: 'pet-grooming',
    tagline: 'Srećan pas, uredna dlaka.',
    description: 'Kupanje, šišanje i nega dlake za pse svih rasa, uz puno strpljenja i ljubavi.',
    color: '#f59e0b', booking: 'appointment',
    services: [
      ['Kupanje i feniranje', 'Nega dlake šamponom prilagođenim rasi.', 'od 2.000 RSD'],
      ['Šišanje', 'Oblikovanje dlake prema rasi ili želji.', 'od 3.500 RSD'],
      ['Nega noktiju i ušiju', 'Skraćivanje noktiju i čišćenje ušiju.', 'od 1.000 RSD'],
    ],
  }),
  // — Auto i moto —
  compactPreset({
    id: 'tire', name: 'Vulkanizer', category: 'auto', icon: '🛞',
    layout: 'utility',
    businessName: 'Tire Pro', slug: 'tire-pro',
    tagline: 'Siguran oslonac na putu.',
    description: 'Zamena guma, balansiranje i vulkanizacija, brzo i uz proveru pritiska.',
    color: '#334155', booking: 'quote',
    services: [
      ['Zamena guma', 'Montaža i demontaža svih dimenzija.', 'od 1.200 RSD'],
      ['Balansiranje', 'Ujednačena vožnja bez vibracija.', 'od 800 RSD'],
      ['Vulkanizacija', 'Krpljenje i sanacija oštećenja.', 'od 1.500 RSD'],
    ],
  }),
  compactPreset({
    id: 'car-rent', name: 'Rent a car', category: 'auto', icon: '🚙',
    layout: 'utility',
    businessName: 'Rent Auto', slug: 'rent-auto',
    tagline: 'Vaš auto, kada vam treba.',
    description: 'Iznajmljivanje vozila uz fleksibilne uslove, puno osiguranje i dostavu na adresu.',
    color: '#0284c7', booking: 'reservation',
    services: [
      ['Dnevni najam', 'Vozilo sa punim osiguranjem.', 'od 4.000 RSD/dan'],
      ['Nedeljni najam', 'Povoljniji paket za duže putovanje.', 'od 22.000 RSD'],
      ['Prevoz do aerodroma', 'Transfer sa vozačem.', 'po dogovoru'],
    ],
  }),
  compactPreset({
    id: 'towing', name: 'Šlep služba', category: 'auto', icon: '🚨',
    layout: 'utility',
    businessName: 'Auto Šlep 24h', slug: 'auto-slep-24h',
    tagline: 'Tu smo kada je najteže.',
    description: 'Dežurna šlep služba 24 sata, prevoz vozila do servisa ili kućne adrese.',
    color: '#dc2626', booking: 'quote',
    services: [
      ['Šlep do servisa', 'Brza intervencija na terenu.', 'od 5.000 RSD'],
      ['Prevoz vozila', 'Transport na duže relacije.', 'po kilometru'],
      ['Pomoć na putu', 'Paljenje akumulatora i sitne popravke.', 'od 2.500 RSD'],
    ],
  }),
  // — Ugostiteljstvo —
  compactPreset({
    id: 'hotel', name: 'Hotel i apartmani', category: 'hospitality', icon: '🏨',
    layout: 'premium',
    businessName: 'Apartmani More', slug: 'apartmani-more',
    tagline: 'Odmor bez brige.',
    description: 'Udobni apartmani blizu centra, sa doručkom i fleksibilnim prijavljivanjem.',
    color: '#0891b2', booking: 'reservation',
    services: [
      ['Noćenje sa doručkom', 'Dvokrevetna soba i doručak.', 'od 6.500 RSD'],
      ['Apartman', 'Kompletno opremljen apartman za porodicu.', 'od 9.000 RSD'],
      ['Dugi boravak', 'Posebni uslovi za boravak od 7 dana.', 'po dogovoru'],
    ],
  }),
  compactPreset({
    id: 'catering', name: 'Ketering', category: 'hospitality', icon: '🍲',
    layout: 'premium',
    businessName: 'Ketering Delikates', slug: 'ketering-delikates',
    tagline: 'Ukus koji dolazi vama.',
    description: 'Ketering za poslovne ručkove, proslave i događaje, uz dostavu i posluženje.',
    color: '#b45309', booking: 'quote',
    services: [
      ['Poslovni ručkovi', 'Dnevni meni za kancelarije.', 'od 900 RSD/osobi'],
      ['Proslave', 'Hladni i topli bife po dogovoru.', 'po dogovoru'],
      ['Koktel', 'Finger food i piće dobrodošlice.', 'po dogovoru'],
    ],
  }),
  compactPreset({
    id: 'pizzeria', name: 'Picerija', category: 'hospitality', icon: '🍕',
    layout: 'premium',
    businessName: 'Pizzeria Roma', slug: 'pizzeria-roma',
    tagline: 'Iz peći, toplo do stola.',
    description: 'Pizza iz krušne peći, sveže testenine i salate, uz dostavu na kućnu adresu.',
    color: '#b91c1c', booking: 'reservation',
    services: [
      ['Pizza', 'Klasične i autorske kombinacije.', 'od 1.200 RSD'],
      ['Testenine', 'Sveže pripremljene po porudžbini.', 'od 900 RSD'],
      ['Dostava', 'Isporuka na adresu u roku od 45 minuta.', 'od 200 RSD'],
    ],
  }),
  // — Zdravlje —
  compactPreset({
    id: 'vet', name: 'Veterinarska ambulanta', category: 'health', icon: '🐾',
    layout: 'booking',
    businessName: 'Vet Care', slug: 'vet-care',
    tagline: 'Nega za svakog ljubimca.',
    description: 'Pregledi, vakcinacija i savetovanje za pse, mačke i male životinje.',
    color: '#15803d', booking: 'appointment',
    services: [
      ['Pregled', 'Klinički pregled i savet.', 'od 2.500 RSD'],
      ['Vakcinacija', 'Vakcine po propisanom kalendaru.', 'od 3.000 RSD'],
      ['Stomatologija', 'Čišćenje kamenca i sanacija zuba.', 'po proceni'],
    ],
  }),
  compactPreset({
    id: 'psychology', name: 'Psihoterapija', category: 'health', icon: '🧠',
    layout: 'editorial',
    businessName: 'Psihoterapija Centar', slug: 'psihoterapija-centar',
    tagline: 'Prostor za razgovor.',
    description: 'Individualna i bračna psihoterapija, u ordinaciji ili online, uz punu diskreciju.',
    color: '#6d28d9', booking: 'consultation',
    services: [
      ['Individualna terapija', 'Rad na anksioznosti, stresu i odnosima.', 'od 4.000 RSD'],
      ['Bračno savetovanje', 'Zajedničke seanse za partnere.', 'od 5.500 RSD'],
      ['Online seansa', 'Terapija preko video poziva.', 'od 4.000 RSD'],
    ],
  }),
  compactPreset({
    id: 'nutrition', name: 'Nutricionista', category: 'health', icon: '🥗',
    layout: 'booking',
    businessName: 'Nutri Plan', slug: 'nutri-plan',
    tagline: 'Plan koji se drži.',
    description: 'Individualni planovi ishrane i praćenje rezultata, bez strogih i neodrživih dijeta.',
    color: '#65a30d', booking: 'consultation',
    services: [
      ['Prvi pregled', 'Analiza navika i sastava tela.', 'od 3.500 RSD'],
      ['Plan ishrane', 'Jelovnik prilagođen cilju i načinu života.', 'od 6.000 RSD'],
      ['Praćenje', 'Kontrolni pregledi i korekcija plana.', 'od 2.000 RSD'],
    ],
  }),
  // — Sport i fitnes —
  compactPreset({
    id: 'yoga', name: 'Joga studio', category: 'fitness', icon: '🧘',
    layout: 'bold',
    businessName: 'Yoga Space', slug: 'yoga-space',
    tagline: 'Disanje, pokret, mir.',
    description: 'Joga za sve nivoe, u malim grupama i uz posvećene instruktore.',
    color: '#0f766e', booking: 'group',
    services: [
      ['Joga za početnike', 'Osnove pokreta i disanja.', 'od 1.200 RSD'],
      ['Vinyasa', 'Dinamična praksa za iskusnije.', 'od 1.500 RSD'],
      ['Meditacija', 'Vođena meditacija i opuštanje.', 'od 900 RSD'],
    ],
  }),
  compactPreset({
    id: 'dance', name: 'Plesna škola', category: 'fitness', icon: '💃',
    layout: 'bold',
    businessName: 'Dance Studio', slug: 'dance-studio',
    tagline: 'Ples je najbolja zabava.',
    description: 'Grupni i individualni časovi plesa za decu i odrasle, bez obzira na iskustvo.',
    color: '#e11d48', booking: 'group',
    services: [
      ['Latino plesovi', 'Salsa, bachata i cha-cha.', 'od 2.000 RSD'],
      ['Standardni plesovi', 'Valcer, tango i fokstrot.', 'od 2.000 RSD'],
      ['Društveni ples', 'Opustite se i naučite osnove.', 'od 1.500 RSD'],
    ],
  }),
  compactPreset({
    id: 'martial', name: 'Borilački klub', category: 'fitness', icon: '🥊',
    layout: 'bold',
    businessName: 'Fight Club', slug: 'fight-club',
    tagline: 'Snaga i disciplina.',
    description: 'Treninzi za decu i odrasle, od rekreativnog vežbanja do takmičarske pripreme.',
    color: '#b91c1c', booking: 'group',
    services: [
      ['MMA', 'Kompletna borilačka priprema.', 'od 2.500 RSD'],
      ['Boks', 'Tehnika, kondicija i sparing.', 'od 2.000 RSD'],
      ['Samoodbrana', 'Praktične tehnike za svakodnevicu.', 'od 1.800 RSD'],
    ],
  }),
  // — Edukacija —
  compactPreset({
    id: 'music-school', name: 'Muzička škola', category: 'education', icon: '🎹',
    layout: 'editorial',
    businessName: 'Muzička Škola Note', slug: 'muzicka-skola-note',
    tagline: 'Prvi akord je najvažniji.',
    description: 'Individualna nastava klavira, gitare i pevanja za decu i odrasle.',
    color: '#7c2d12', booking: 'appointment',
    services: [
      ['Klavir', 'Individualni časovi za sve uzraste.', 'od 2.000 RSD'],
      ['Gitara', 'Akustična i električna gitara.', 'od 2.000 RSD'],
      ['Pevanje', 'Tehnika disanja i interpretacija.', 'od 2.500 RSD'],
    ],
  }),
  compactPreset({
    id: 'tutoring', name: 'Instrukcije', category: 'education', icon: '📖',
    layout: 'editorial',
    businessName: 'Instrukcije Plus', slug: 'instrukcije-plus',
    tagline: 'Gradivo koje konačno legne.',
    description: 'Individualne instrukcije i priprema za prijemne ispite, uživo ili online.',
    color: '#1d4ed8', booking: 'appointment',
    services: [
      ['Matematika', 'Osnovna škola i gimnazija.', 'od 1.500 RSD'],
      ['Fizika', 'Objašnjenje kroz primere i zadatke.', 'od 1.500 RSD'],
      ['Priprema za prijemni', 'Sistematska priprema i testovi.', 'od 2.000 RSD'],
    ],
  }),
  compactPreset({
    id: 'it-academy', name: 'IT akademija', category: 'education', icon: '💻',
    layout: 'editorial',
    businessName: 'Code Academy', slug: 'code-academy',
    tagline: 'Od nule do prvog posla.',
    description: 'Praktični kursevi programiranja i dizajna, u malim grupama i uz mentore iz industrije.',
    color: '#4338ca', booking: 'group',
    services: [
      ['Web development', 'HTML, CSS, JavaScript i React.', 'od 45.000 RSD'],
      ['Python', 'Osnove programiranja i automatizacija.', 'od 40.000 RSD'],
      ['UI/UX dizajn', 'Figmа, prototipi i korisničko iskustvo.', 'od 42.000 RSD'],
    ],
  }),
  compactPreset({
    id: 'kindergarten', name: 'Vrtić', category: 'education', icon: '🧸',
    businessName: 'Vrtić Sunce', slug: 'vrtic-sunce',
    tagline: 'Sigurno mesto za rast.',
    description: 'Celodnevni i poludnevni boravak za decu od jedne do šest godina.',
    color: '#f59e0b', booking: 'quote',
    services: [
      ['Celodnevni boravak', 'Obroci, igra i odmor.', 'po dogovoru'],
      ['Poludnevni boravak', 'Jutarnji ili popodnevni program.', 'po dogovoru'],
      ['Jaslice', 'Program za najmlađe uz posebnu negu.', 'po dogovoru'],
    ],
  }),
  // — Usluge u kući —
  compactPreset({
    id: 'plumber', name: 'Vodoinstalater', category: 'home', icon: '🚰',
    layout: 'utility',
    businessName: 'Vodo Instal', slug: 'vodo-instal',
    tagline: 'Voda pod kontrolom.',
    description: 'Popravke i instalacije vodovodnih i grejnih sistema, bez odlaganja.',
    color: '#0369a1', booking: 'quote',
    services: [
      ['Popravka slavina', 'Zamena kartuše i dihtunga.', 'od 2.000 RSD'],
      ['Zamena cevi', 'Nove instalacije i rekonstrukcije.', 'po proceni'],
      ['Hitne intervencije', 'Dežurstvo za curenje i havarije.', 'od 4.000 RSD'],
    ],
  }),
  compactPreset({
    id: 'cleaning', name: 'Čišćenje', category: 'home', icon: '🧽',
    layout: 'utility',
    businessName: 'Clean Pro', slug: 'clean-pro',
    tagline: 'Čisto bez vašeg truda.',
    description: 'Generalno i dubinsko čišćenje stanova, kuća i poslovnih prostora.',
    color: '#0d9488', booking: 'quote',
    services: [
      ['Generalno čišćenje', 'Stanovi i kuće do 100 m².', 'od 6.000 RSD'],
      ['Dubinsko čišćenje', 'Nameštaj, tepisi i tvrdokorne mrlje.', 'od 9.000 RSD'],
      ['Poslovni prostori', 'Redovno održavanje kancelarija.', 'po dogovoru'],
    ],
  }),
  compactPreset({
    id: 'ac-service', name: 'Klima servis', category: 'home', icon: '❄️',
    layout: 'utility',
    businessName: 'Klima Servis', slug: 'klima-servis',
    tagline: 'Prihvatljiva temperatura cele godine.',
    description: 'Servis, montaža i punjenje klima uređaja, uz redovno održavanje.',
    color: '#0ea5e9', booking: 'quote',
    services: [
      ['Servis klime', 'Čišćenje filtera i provera rada.', 'od 3.500 RSD'],
      ['Montaža', 'Ugradnja nove klima jedinice.', 'od 12.000 RSD'],
      ['Punjenje gasa', 'Dopuna freona i provera zaptivenosti.', 'od 4.500 RSD'],
    ],
  }),
  compactPreset({
    id: 'carpenter', name: 'Stolar', category: 'home', icon: '🪚',
    layout: 'utility',
    businessName: 'Stolarstvo Drvo', slug: 'stolarstvo-drvo',
    tagline: 'Nameštaj po meri.',
    description: 'Izrada kuhinja, plakara i nameštaja po meri, od ideje do montaže.',
    color: '#92400e', booking: 'quote',
    services: [
      ['Kuhinje po meri', 'Projektovanje i izrada.', 'po proceni'],
      ['Plakari', 'Ugradni i samostojeći.', 'po proceni'],
      ['Nameštaj po meri', 'Stolovi, police i ostalo.', 'po proceni'],
    ],
  }),
  compactPreset({
    id: 'moving', name: 'Selidbe', category: 'home', icon: '📦',
    layout: 'utility',
    businessName: 'Selidbe Express', slug: 'selidbe-express',
    tagline: 'Selidba bez stresa.',
    description: 'Selidbe stanova i kancelarija, uz pakovanje, utovar i prevoz.',
    color: '#475569', booking: 'quote',
    services: [
      ['Selidba stana', 'Utovar, prevoz i istovar.', 'od 15.000 RSD'],
      ['Selidba kancelarije', 'Organizovano preseljenje opreme.', 'po proceni'],
      ['Kombi prevoz', 'Najam vozila sa vozačem.', 'od 6.000 RSD'],
    ],
  }),
  // — Profesionalne usluge —
  compactPreset({
    id: 'lawyer', name: 'Advokat', category: 'professional', icon: '⚖️',
    layout: 'editorial',
    businessName: 'Advokatska Kancelarija', slug: 'advokatska-kancelarija',
    tagline: 'Pravna sigurnost.',
    description: 'Pravno savetovanje i zastupanje u građanskim i privrednim predmetima.',
    color: '#1e293b', booking: 'consultation',
    services: [
      ['Pravno savetovanje', 'Usmena pravna pomoć i mišljenje.', 'od 3.000 RSD'],
      ['Zastupanje', 'Zastupanje pred sudom.', 'po dogovoru'],
      ['Ugovori', 'Izrada i revizija ugovora.', 'od 8.000 RSD'],
    ],
  }),
  compactPreset({
    id: 'realestate', name: 'Nekretnine', category: 'professional', icon: '🏢',
    layout: 'editorial',
    businessName: 'Agencija Nekretnina', slug: 'agencija-nekretnina',
    tagline: 'Prava adresa, bez lutanja.',
    description: 'Posredovanje u prodaji i kupovini stanova, kuća i poslovnih prostora.',
    color: '#0f766e', booking: 'consultation',
    services: [
      ['Prodaja stana', 'Procena, fotografije i oglasi.', 'po dogovoru'],
      ['Kupovina', 'Pronalaženje nekretnine po meri.', 'po dogovoru'],
      ['Procena vrednosti', 'Realna procena tržišne cene.', 'od 5.000 RSD'],
    ],
  }),
  compactPreset({
    id: 'marketing', name: 'Marketing agencija', category: 'professional', icon: '📈',
    layout: 'editorial',
    businessName: 'Digital Studio', slug: 'digital-studio',
    tagline: 'Vidljivost koja donosi klijente.',
    description: 'Strategija, društvene mreže i plaćeni oglasi za male i srednje biznise.',
    color: '#c026d3', booking: 'consultation',
    services: [
      ['Strategija', 'Plan kanala i sadržaja.', 'od 30.000 RSD'],
      ['Društvene mreže', 'Vođenje profila i objave.', 'od 25.000 RSD/mes'],
      ['Plaćeni oglasi', 'Kampanje i optimizacija.', 'po dogovoru'],
    ],
  }),
  compactPreset({
    id: 'photo-studio', name: 'Foto studio', category: 'professional', icon: '📷',
    layout: 'portfolio',
    businessName: 'Foto Studio', slug: 'foto-studio',
    tagline: 'Trenuci koji ostaju.',
    description: 'Portreti, venčanja i komercijalna fotografija, uz uređivanje i obradu.',
    color: '#334155', booking: 'appointment',
    services: [
      ['Portret', 'Studijsko snimanje i obrada.', 'od 6.000 RSD'],
      ['Venčanje', 'Celodnevno praćenje događaja.', 'od 45.000 RSD'],
      ['Proizvodi', 'Fotografija za prodaju i kataloge.', 'po dogovoru'],
    ],
  }),
  // — Prodavnice i zanat —
  compactPreset({
    id: 'clothes', name: 'Prodavnica odeće', category: 'retail', icon: '👗',
    layout: 'portfolio',
    businessName: 'Moda Shop', slug: 'moda-shop',
    tagline: 'Stil za svaki dan.',
    description: 'Ženska i muška kolekcija, uz lično savetovanje pri izboru.',
    color: '#be185d', booking: 'quote',
    services: [
      ['Ženska kolekcija', 'Dnevne i svečane kombinacije.', 'od 3.000 RSD'],
      ['Muška kolekcija', 'Košulje, pantalone i jakne.', 'od 3.500 RSD'],
      ['Dodaci', 'Tašne, kaiševi i nakit.', 'od 1.500 RSD'],
    ],
    products: [
      ['Lanena košulja', 'Opušten kroj, prirodan materijal.', 4490],
      ['Midi suknja', 'Srednja dužina, svakodnevna.', 3990],
      ['Kožna tašna', 'Ručni rad, ograničena serija.', 8900],
    ],
    blocks: ['hero', 'products', 'gallery', 'about', 'services', 'reviews', 'faq', 'hours', 'booking', 'map', 'contact'],
  }),
  compactPreset({
    id: 'bookstore', name: 'Knjižara', category: 'retail', icon: '📚',
    layout: 'portfolio',
    businessName: 'Knjižara Reč', slug: 'knjizara-rec',
    tagline: 'Dobra knjiga je uvek tu.',
    description: 'Knjige, školski pribor i pokloni, uz mogućnost poručivanja naslova.',
    color: '#78350f', booking: 'quote',
    services: [
      ['Knjige', 'Domaći i strani naslovi.', 'od 800 RSD'],
      ['Školski pribor', 'Sveske, olovke i oprema.', 'od 100 RSD'],
      ['Pokloni', 'Ideje za svaku priliku.', 'od 500 RSD'],
    ],
    products: [
      ['Roman „Na Drini ćuprija“', 'Ivo Andrić, tvrdi povez.', 1890],
      ['Sveska A5, tačkasta', 'Za pisanje i skiciranje.', 690],
      ['Poklon paket', 'Knjiga, blok i čestitka.', 2500],
    ],
    blocks: ['hero', 'products', 'gallery', 'about', 'services', 'reviews', 'faq', 'hours', 'booking', 'map', 'contact'],
  }),
  compactPreset({
    id: 'jewelry', name: 'Zlatara', category: 'retail', icon: '💍',
    layout: 'portfolio',
    businessName: 'Zlatara Sjaj', slug: 'zlatara-sjaj',
    tagline: 'Detalj koji traje.',
    description: 'Prstenje, nakit po meri i popravke, uz sertifikat o kvalitetu.',
    color: '#a16207', booking: 'quote',
    services: [
      ['Prstenje', 'Burme i veridbeni prstenovi.', 'od 25.000 RSD'],
      ['Nakit po meri', 'Izrada prema vašoj ideji.', 'po dogovoru'],
      ['Popravke', 'Zamena kopči i poliranje.', 'od 2.000 RSD'],
    ],
    products: [
      ['Srebrne minđuše', 'Ručni rad, 925 srebro.', 6900],
      ['Zlatni prsten', '14k zlato, veličine 50–60.', 42000],
      ['Narukvica sa inicijalom', 'Gravura po želji.', 12500],
    ],
    blocks: ['hero', 'products', 'gallery', 'about', 'services', 'reviews', 'faq', 'hours', 'booking', 'map', 'contact'],
  }),
];

// Generički šablon: korisnik unosi naziv i delatnost, a struktura je spremna za izmenu.
const customSeed: PresetSeed = {
  id: 'custom',
  name: 'Druga delatnost',
  categoryId: 'other',
  icon: '✨',
  businessName: 'Vaš biznis',
  slug: 'vas-biznis',
  tagline: 'Usluga po vašoj meri.',
  description: 'Ukratko predstavite svoj biznis, usluge i način kontakta. Sve tekstove možete slobodno da izmenite.',
  phone: '+381 60 000 0000',
  email: 'kontakt@vasbiznis.rs',
  address: 'Beograd, Srbija',
  accentColor: '#4f46e5',
  bookingType: 'appointment',
  services: [
    { name: 'Usluga 1', description: 'Kratko opišite šta nudite.', price: 'po dogovoru' },
    { name: 'Usluga 2', description: 'Dodajte još jednu uslugu iz svoje ponude.', price: 'po dogovoru' },
    { name: 'Konsultacija', description: 'Razgovor o vašim potrebama.', price: 'besplatno' },
  ],
};

const presetSeeds: PresetSeed[] = [...basePresets, ...extraPresets, customSeed];

// Podrazumevano trajanje termina po delatnosti (u minutima).
const CATEGORY_DURATION: Record<CategoryId, number> = {
  beauty: 60,
  auto: 90,
  hospitality: 90,
  health: 45,
  fitness: 60,
  education: 60,
  home: 120,
  professional: 60,
  retail: 30,
  other: 60,
};

// Izuzeci: broj = minuti, { days } = posao koji traje ceo dan ili više dana.
type DurationSpec = number | { days: number };
const PRESET_DURATIONS: Record<string, DurationSpec[]> = {
  painter: [480, { days: 2 }, { days: 3 }],
  moving: [{ days: 1 }, { days: 1 }, 240],
  'photo-studio': [120, { days: 1 }, 120],
  carpenter: [{ days: 1 }, { days: 1 }, { days: 1 }],
  cleaning: [240, 360, 240],
  'ac-service': [120, 240, 90],
  electrician: [60, 180, 240],
  mechanic: [120, 60, 90],
  'car-wash': [60, 180, 120],
  massage: [60, 90, 60],
  tattoo: [60, 180, 90],
  'pet-grooming': [90, 120, 30],
  dentist: [45, 60, 90],
  'it-academy': [240, 240, 240],
  restaurant: [120, 120, 180],
  hotel: [{ days: 1 }, { days: 1 }, { days: 1 }],
  'car-rent': [{ days: 1 }, { days: 7 }, 120],
};

function buildDraft(seed: PresetSeed): SiteDraft {
  const overrides = PRESET_DURATIONS[seed.id];
  const services: Service[] = seed.services.map((service, index) => {
    const spec = overrides?.[index];
    if (spec && typeof spec === 'object') {
      return { ...service, durationDays: spec.days };
    }
    return { ...service, durationMinutes: typeof spec === 'number' ? spec : CATEGORY_DURATION[seed.categoryId] };
  });

  return {
    templateId: seed.id,
    categoryId: seed.categoryId,
    bookingType: seed.bookingType,
    icon: seed.icon,
    businessName: seed.businessName,
    businessType: seed.name,
    slug: seed.slug,
    tagline: seed.tagline,
    description: seed.description,
    phone: seed.phone,
    email: seed.email,
    address: seed.address,
    hours: seed.hours ?? DEFAULT_HOURS,
    accentColor: seed.accentColor,
    layoutId: seed.layout ?? 'classic',
    services,
    products: (seed.products ?? []).map((product) => ({ ...product })),
    availability: cloneAvailability(seed.availability ?? DEFAULT_AVAILABILITY),
    reviews: seed.reviews ?? [
      { name: 'Milica P.', text: 'Izuzetna usluga i ljubazno osoblje. Sve preporuke!', rating: 5 },
      { name: 'Marko J.', text: 'Profesionalno, brzo i po fer ceni. Vraćam se ponovo.', rating: 5 },
      { name: 'Ana S.', text: 'Prija mi atmosfera i kvalitet. Tačno ono što mi je trebalo.', rating: 4 },
    ],
    faq: seed.faq ?? [
      { question: 'Kako da zakažem termin?', answer: 'Najlakše kroz formu na ovom sajtu, ili nas pozovite telefonom.' },
      { question: 'Koje je radno vreme?', answer: 'Radnim danima od 09 do 17h, subotom do 14h.' },
      { question: 'Da li je potrebna akontacija?', answer: 'Za većinu usluga nije, o detaljima se dogovaramo unapred.' },
    ],
    gallery: seed.gallery ?? [
      { label: 'Naš rad', emoji: '✨' },
      { label: 'Prostor', emoji: '🏠' },
      { label: 'Detalji', emoji: '📸' },
    ],
    visibleBlocks: seed.blocks ?? (seed.address ? withMap(DEFAULT_BLOCKS) : DEFAULT_BLOCKS),
  };
}

// Mapa ima smisla samo kada postoji adresa; ubacujemo je pre kontakta.
function withMap(blocks: BlockId[]): BlockId[] {
  if (blocks.includes('map')) return blocks;
  const index = blocks.indexOf('contact');
  if (index === -1) return [...blocks, 'map'];
  return [...blocks.slice(0, index), 'map', ...blocks.slice(index)];
}

const presets = presetSeeds.map(buildDraft);

function copyTemplate(templateId: string): SiteDraft {
  const found = presets.find((preset) => preset.templateId === templateId);
  return JSON.parse(JSON.stringify(found ?? presets[0])) as SiteDraft;
}

function slugify(value: string): string {
  const map: Record<string, string> = { č: 'c', ć: 'c', ž: 'z', š: 's', đ: 'd' };
  const slug = value
    .toLowerCase()
    .replace(/[čćžšđ]/g, (char) => map[char] ?? char)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || `sajt-${Date.now()}`;
}

// Pravi generički sajt za delatnost koje nema u katalogu.
function buildCustomDraft(name: string, businessType: string, bookingType: BookingType): SiteDraft {
  const base = copyTemplate('custom');
  const cleanName = name.trim() || 'Moj biznis';
  const cleanType = businessType.trim();
  return {
    ...base,
    templateId: 'custom',
    businessName: cleanName,
    businessType: cleanType || 'Usluge',
    slug: slugify(cleanName),
    tagline: cleanType ? `${cleanType} — usluga po vašoj meri.` : 'Usluga po vašoj meri.',
    description: `Dobrodošli u ${cleanName}.${cleanType ? ` Bavimo se: ${cleanType.toLowerCase()}.` : ''} Kontaktirajte nas i dogovorite termin.`,
    bookingType,
  };
}

function readBookings(): Booking[] {
  try {
    const saved = localStorage.getItem(BOOKINGS_KEY);
    if (!saved) return [];
    const rows = JSON.parse(saved) as Partial<Booking>[];
    return rows.map((row) => ({
      id: String(row.id ?? ''),
      businessName: row.businessName ?? '',
      clientName: row.clientName ?? '',
      phone: row.phone ?? '',
      service: row.service ?? '',
      date: row.date ?? '',
      time: row.time ?? '',
      siteId: row.siteId ?? null,
      status: row.status || 'Novo',
      note: row.note ?? '',
    }));
  } catch {
    return [];
  }
}

function normalizeDraft(parsed: Partial<SiteDraft>): SiteDraft | null {
  if (!parsed.templateId || !Array.isArray(parsed.services) || !Array.isArray(parsed.visibleBlocks)) {
    return null;
  }
  const base = copyTemplate(parsed.templateId);
  const parsedAvailability = parsed.availability;
  const availability: Availability = parsedAvailability && Array.isArray(parsedAvailability.week) && parsedAvailability.week.length === 7
    ? {
        week: parsedAvailability.week.map((day, index) => ({
          open: Boolean(day?.open),
          start: day?.start || base.availability.week[index].start,
          end: day?.end || base.availability.week[index].end,
        })),
        slotMinutes: parsedAvailability.slotMinutes ?? base.availability.slotMinutes,
        bufferMinutes: parsedAvailability.bufferMinutes ?? base.availability.bufferMinutes,
        blockedDates: Array.isArray(parsedAvailability.blockedDates) ? parsedAvailability.blockedDates : base.availability.blockedDates,
      }
    : cloneAvailability(base.availability);
  return {
    ...base,
    ...parsed,
    categoryId: parsed.categoryId ?? base.categoryId,
    bookingType: parsed.bookingType ?? base.bookingType,
    layoutId: parsed.layoutId ?? base.layoutId ?? 'classic',
    icon: parsed.icon ?? base.icon,
    hours: parsed.hours ?? base.hours,
    reviews: parsed.reviews ?? base.reviews,
    faq: parsed.faq ?? base.faq,
    // Stare adrese slika (npr. Pollinations) više nisu upotrebljive — vraćamo
    // praznu pločicu umesto reklamne slike.
    heroImageUrl: isBrokenImageUrl(parsed.heroImageUrl) ? undefined : parsed.heroImageUrl,
    gallery: (parsed.gallery ?? base.gallery).map((item) =>
      isBrokenImageUrl(item.imageUrl) ? { ...item, imageUrl: undefined } : item,
    ),
    // Proizvodi: stariji nacrti ih nemaju, a šabloni prodavnica dolaze sa
    // primerima. ID mora da postoji jer se korpa vezuje za njega.
    products: (Array.isArray(parsed.products) ? parsed.products : base.products ?? []).map((product, index) => ({
      id: typeof product.id === 'string' && product.id ? product.id.slice(0, 60) : `p-${index + 1}`,
      name: typeof product.name === 'string' ? product.name.slice(0, 80) : '',
      description: typeof product.description === 'string' ? product.description.slice(0, 240) : '',
      price: Math.max(0, Math.round(Number(product.price) || 0)),
      imageUrl: isBrokenImageUrl(product.imageUrl) ? undefined : product.imageUrl,
      badge: typeof product.badge === 'string' && product.badge ? product.badge.slice(0, 20) : undefined,
      inStock: product.inStock !== false,
    })).filter((product) => product.name),
    // Stariji nacrti nemaju trajanje po usluzi — dopunjujemo iz šablona.
    services: Array.isArray(parsed.services) && parsed.services.length > 0
      ? parsed.services.map((service, index) => {
          const fallback = base.services[index];
          return {
            ...service,
            durationMinutes: service.durationMinutes ?? fallback?.durationMinutes,
            durationDays: service.durationDays ?? fallback?.durationDays,
          };
        })
      : base.services,
    availability,
  };
}

function translateDbError(message: string): string {
  if (message.includes('duplicate key')) {
    return 'Poddomen je već zauzet na vašem nalogu. Promenite poddomen.';
  }
  if (message.includes('dozvoljava najviše')) {
    return message;
  }
  if (message.includes('row-level security')) {
    return 'Nemate dozvolu za ovu izmenu.';
  }
  return message;
}

type SiteImagePlan = { hero?: string; gallery?: { label: string; url?: string }[] };

type DomainInfo = {
  domain: string;
  verified: boolean;
  misconfigured: boolean;
  cname: string;
  aRecords: string[];
};

// Slike popunjavamo samo tamo gde ih nema. Tako „Popuni ceo sajt“ ne briše
// fotografije koje je korisnik već izabrao ili uploadovao.
function withImagePlan(source: SiteDraft, plan: SiteImagePlan): SiteDraft {
  return {
    ...source,
    heroImageUrl: source.heroImageUrl || plan.hero,
    gallery: source.gallery.map((item, index) => {
      const url = plan.gallery?.[index]?.url;
      return !url || item.imageUrl ? item : { ...item, imageUrl: url };
    }),
  };
}

export default function SiteBuilder() {
  const { ready: authReady, configured, user, profile, signOut } = useAuth();
  const [screen, setScreen] = useState<Screen>('home');
  const [draft, setDraft] = useState<SiteDraft | null>(null);
  const [notice, setNotice] = useState('');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingMessage, setBookingMessage] = useState('');
  const [bookingCount, setBookingCount] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState<CategoryId | 'all'>('all');
  // Na početnoj se prvo prikazuje nekoliko izdvojenih šablona — 60 kartica
  // odjednom je previše. Ostali su jedan klik dalje, i dalje grupisani po delatnosti.
  const [showAllTemplates, setShowAllTemplates] = useState(false);
  const [blockedDateInput, setBlockedDateInput] = useState('');
  const [cloudSiteId, setCloudSiteId] = useState<string | null>(null);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [authReason, setAuthReason] = useState('');
  const [authReturn, setAuthReturn] = useState<Screen>('home');
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customType, setCustomType] = useState('');
  const [customBooking, setCustomBooking] = useState<BookingType>('appointment');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [imageNotice, setImageNotice] = useState('');
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  const [photoNotice, setPhotoNotice] = useState('');
  const [domainInput, setDomainInput] = useState('');
  const [domainBusy, setDomainBusy] = useState(false);
  const [domainNotice, setDomainNotice] = useState('');
  const [domainInfo, setDomainInfo] = useState<DomainInfo | null>(null);
  // Da li je platforma već povezala svoj domen (tada besplatna adresa ima smisla).
  const sitesDomainReady = isSiteDomainConfigured();
  const [siteAiBusy, setSiteAiBusy] = useState(false);
  const [siteAiStep, setSiteAiStep] = useState<'text' | 'images'>('text');
  const [siteAiNotice, setSiteAiNotice] = useState('');

  const requireAuth = (reason: string, returnTo: Screen) => {
    setAuthReason(reason);
    setAuthReturn(returnTo);
    setScreen('auth');
  };

  useEffect(() => {
    if (!authReady) return;

    let active = true;
    const loadInitialBookings = async () => {
      // U demo režimu (bez Supabase ključeva) upiti ostaju u pregledaču.
      if (!configured) {
        if (active) setBookings(readBookings());
        return;
      }

      // Bez prijave ne zovemo API — upiti su vezani za nalog.
      if (!user) {
        if (active) setBookings([]);
        return;
      }

      try {
        const client = getSupabaseClient();
        const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
        if (!token) return;

        const res = await fetch('/api/leads', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && active) {
          const data = (await res.json()) as { leads?: LeadRow[] };
          setBookings((data.leads ?? []).map(mapLead));
        }
      } catch (err) {
        console.error('Greška pri učitavanju upita:', err);
      }
    };
    void loadInitialBookings();
    return () => { active = false; };
  }, [authReady, user, configured]);

  // Sopstveni domen se čita kad je sajt sačuvan na nalog.
  useEffect(() => {
    if (!configured || !user || !cloudSiteId) return;

    let active = true;
    void (async () => {
      try {
        const client = getSupabaseClient();
        const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
        if (!token) return;
        const res = await fetch(`/api/domains?siteId=${encodeURIComponent(cloudSiteId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json()) as { domain?: DomainInfo | null; error?: string };
        if (!active) return;
        if (res.ok) setDomainInfo(data.domain ?? null);
        else if (data.error) setDomainNotice(data.error);
      } catch {
        // Domen je dodatak — greška ne sme da blokira uređivač.
      }
    })();

    return () => { active = false; };
  }, [configured, user, cloudSiteId]);

  const openDraft = (next: SiteDraft) => {
    setDraft(next);
    setCloudSiteId(null);
    setPublishedSlug(null);
    setBookingMessage('');
    setNotice('');
    setDomainInfo(null);
    setDomainInput('');
    setDomainNotice('');
    setScreen('editor');
  };

  const openTemplate = (templateId: string) => openDraft(copyTemplate(templateId));

  const updateDraft = <K extends keyof SiteDraft>(key: K, value: SiteDraft[K]) => {
    setDraft((current) => current ? { ...current, [key]: value } : current);
    setNotice('');
  };

  const runAiAssistant = async () => {
    if (!draft || aiBusy) return;

    setAiBusy(true);
    setAiNotice('');
    try {
      const res = await fetch('/api/ai/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: draft.businessName,
          businessType: draft.businessType || presetName(draft.templateId),
          bookingType: bookingTypes.find((type) => type.id === draft.bookingType)?.label ?? draft.bookingType,
        }),
      });
      const data = (await res.json()) as Partial<AiSiteContent> & { error?: string };

      if (!res.ok) {
        setAiNotice(data.error || 'AI trenutno nije dostupan.');
        return;
      }

      if (data.tagline) updateDraft('tagline', data.tagline);
      if (data.description) updateDraft('description', data.description);
      if (Array.isArray(data.services) && data.services.length) updateDraft('services', data.services);
      if (Array.isArray(data.faq) && data.faq.length) updateDraft('faq', data.faq);
      setAiNotice('AI je popunio tekstove. Pregledajte ih i prilagodite pre objave.');
    } catch {
      setAiNotice('Veza sa AI servisom nije uspela. Pokušajte ponovo.');
    } finally {
      setAiBusy(false);
    }
  };

  const generateImages = async () => {
    if (!draft || imageBusy) return;

    setImageBusy(true);
    setImageNotice('');
    try {
      const res = await fetch('/api/ai/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: draft.businessName,
          businessType: draft.businessType || presetName(draft.templateId),
          categoryId: draft.categoryId,
          labels: draft.gallery.map((item) => item.label),
        }),
      });
      const data = (await res.json()) as {
        hero?: string;
        gallery?: { label: string; url?: string }[];
        error?: string;
      };

      if (!res.ok) {
        setImageNotice(data.error || 'Fotografije nisu dodate.');
        return;
      }

      if (data.hero && !draft.heroImageUrl) updateDraft('heroImageUrl', data.hero);
      if (Array.isArray(data.gallery) && data.gallery.length) {
        updateDraft('gallery', draft.gallery.map((item, index) => (item.imageUrl ? item : { ...item, imageUrl: data.gallery?.[index]?.url })));
      }
      setImageNotice('Fotografije su dodate. Možete ih zameniti u uređivaču.');
    } catch {
      setImageNotice('Fotografije nisu dodate. Pokušajte ponovo.');
    } finally {
      setImageBusy(false);
    }
  };

  const authToken = async (): Promise<string | null> => {
    const client = getSupabaseClient();
    return client ? (await client.auth.getSession()).data.session?.access_token ?? null : null;
  };

  // Brišemo staru fotografiju sa storage-a da ne skuplja prostor. Neuspeh ne
  // sme da prekine rad u uređivaču, zato je ovo „best effort“.
  const removeStoredPhoto = async (url?: string) => {
    if (!url || !configured || !user) return;
    try {
      const token = await authToken();
      if (!token) return;
      await fetch('/api/uploads', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
    } catch {
      // Storage je pomoćna stvar — ignorišemo.
    }
  };

  // Zajednički upload za naslovnu, galeriju i proizvode. Vraća javni URL ili
  // null (uz poruku) kada nešto nije u redu.
  const uploadImage = async (file: File | undefined): Promise<string | null> => {
    if (!file) return null;

    if (!configured || !user) {
      requireAuth('Prijavite se da dodate svoju fotografiju.', 'editor');
      return null;
    }

    if (file.size > 4 * 1024 * 1024) {
      setPhotoNotice('Fotografija je veća od 4 MB. Smanjite je pa pokušajte ponovo.');
      return null;
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoNotice('Dozvoljeni formati su JPG, PNG i WebP.');
      return null;
    }

    const token = await authToken();
    if (!token) {
      requireAuth('Prijavite se da dodate svoju fotografiju.', 'editor');
      return null;
    }

    const body = new FormData();
    body.append('file', file);
    const res = await fetch('/api/uploads', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body,
    });
    const data = (await res.json()) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      setPhotoNotice(data.error || 'Fotografija nije sačuvana. Pokušajte ponovo.');
      return null;
    }
    return data.url;
  };

  const uploadPhoto = async (file: File | undefined, target: 'hero' | number) => {
    if (!file || !draft || photoBusy) return;

    const key = target === 'hero' ? 'hero' : `gallery-${target}`;
    setPhotoBusy(key);
    setPhotoNotice('');

    try {
      const url = await uploadImage(file);
      if (!url) return;

      const previous = target === 'hero' ? draft.heroImageUrl : draft.gallery[target]?.imageUrl;
      setDraft((current) => {
        if (!current) return current;
        if (target === 'hero') return { ...current, heroImageUrl: url };
        return {
          ...current,
          gallery: current.gallery.map((item, index) => (index === target ? { ...item, imageUrl: url } : item)),
        };
      });
      void removeStoredPhoto(previous);
      setPhotoNotice('Fotografija je sačuvana.');
    } catch {
      setPhotoNotice('Fotografija nije sačuvana. Pokušajte ponovo.');
    } finally {
      setPhotoBusy(null);
    }
  };

  const uploadProductPhoto = async (file: File | undefined, productId: string) => {
    if (!file || !draft || photoBusy) return;

    setPhotoBusy(`product-${productId}`);
    setPhotoNotice('');

    try {
      const url = await uploadImage(file);
      if (!url) return;

      const previous = draft.products.find((product) => product.id === productId)?.imageUrl;
      setDraft((current) => current
        ? { ...current, products: current.products.map((product) => (product.id === productId ? { ...product, imageUrl: url } : product)) }
        : current);
      void removeStoredPhoto(previous);
      setPhotoNotice('Fotografija proizvoda je sačuvana.');
    } catch {
      setPhotoNotice('Fotografija nije sačuvana. Pokušajte ponovo.');
    } finally {
      setPhotoBusy(null);
    }
  };

  const removePhoto = (target: 'hero' | number) => {
    if (!draft) return;
    const previous = target === 'hero' ? draft.heroImageUrl : draft.gallery[target]?.imageUrl;
    setDraft((current) => {
      if (!current) return current;
      if (target === 'hero') return { ...current, heroImageUrl: undefined };
      return {
        ...current,
        gallery: current.gallery.map((item, index) => (index === target ? { ...item, imageUrl: undefined } : item)),
      };
    });
    void removeStoredPhoto(previous);
    setPhotoNotice('Fotografija je uklonjena.');
  };

  const updateGalleryLabel = (index: number, label: string) => {
    setDraft((current) => current
      ? { ...current, gallery: current.gallery.map((item, itemIndex) => (itemIndex === index ? { ...item, label: label.slice(0, 24) } : item)) }
      : current);
  };

  // --- Proizvodi (prodavnica) ---
  const addProduct = () => {
    setDraft((current) => {
      if (!current) return current;
      const id = `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      return {
        ...current,
        products: [...current.products, { id, name: 'Novi proizvod', description: '', price: 0, inStock: true }],
        visibleBlocks: current.visibleBlocks.includes('products')
          ? current.visibleBlocks
          : [...current.visibleBlocks, 'products'],
      };
    });
  };

  const updateProduct = (id: string, patch: Partial<Product>) => {
    setDraft((current) => current
      ? { ...current, products: current.products.map((product) => (product.id === id ? { ...product, ...patch } : product)) }
      : current);
  };

  const removeProduct = (id: string) => {
    if (!draft) return;
    const previous = draft.products.find((product) => product.id === id)?.imageUrl;
    setDraft((current) => current ? { ...current, products: current.products.filter((product) => product.id !== id) } : current);
    void removeStoredPhoto(previous);
  };

  const domainCall = async (method: 'GET' | 'POST' | 'DELETE') => {
    if (!cloudSiteId) return null;
    const token = await authToken();
    if (!token) {
      requireAuth('Prijavite se da povežete sopstveni domen.', 'editor');
      return null;
    }

    const endpoint = method === 'GET'
      ? `/api/domains?siteId=${encodeURIComponent(cloudSiteId)}`
      : '/api/domains';
    const res = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(method === 'GET'
        ? {}
        : { body: JSON.stringify(method === 'POST' ? { siteId: cloudSiteId, domain: domainInput.trim() } : { siteId: cloudSiteId }) }),
    });

    const data = (await res.json()) as { domain?: DomainInfo | null; error?: string; ok?: boolean };
    if (!res.ok) {
      setDomainNotice(data.error || 'Domen nije moguće sačuvati.');
      return null;
    }
    return data;
  };

  const connectDomain = async () => {
    if (!domainInput.trim() || domainBusy) return;
    setDomainBusy(true);
    setDomainNotice('');
    try {
      const data = await domainCall('POST');
      if (!data) return;
      setDomainInfo(data.domain ?? null);
      setDomainInput('');
      setDomainNotice('Domen je dodat. Podesite DNS zapis ispod, pa kliknite „Proveri“.');
    } catch {
      setDomainNotice('Domen nije moguće povezati. Pokušajte ponovo.');
    } finally {
      setDomainBusy(false);
    }
  };

  const refreshDomain = async () => {
    if (domainBusy) return;
    setDomainBusy(true);
    setDomainNotice('');
    try {
      const data = await domainCall('GET');
      if (!data) return;
      setDomainInfo(data.domain ?? null);
      setDomainNotice(data.domain?.verified && !data.domain.misconfigured
        ? 'Domen je aktivan. Sajt se otvara na vašoj adresi.'
        : 'DNS još nije aktivan. Provera može da potraje do nekoliko sati.');
    } catch {
      setDomainNotice('Provera domena nije uspela. Pokušajte ponovo.');
    } finally {
      setDomainBusy(false);
    }
  };

  const disconnectDomain = async () => {
    if (domainBusy) return;
    setDomainBusy(true);
    setDomainNotice('');
    try {
      const data = await domainCall('DELETE');
      if (!data) return;
      setDomainInfo(null);
      setDomainNotice('Domen je uklonjen. Sajt i dalje radi na besplatnoj adresi.');
    } catch {
      setDomainNotice('Domen nije moguće ukloniti. Pokušajte ponovo.');
    } finally {
      setDomainBusy(false);
    }
  };

  // Jedan klik = ceo sajt. Prvo tekstovi, pa slike, pa sve odjednom u nacrt.
  // Ako AI padne na tekstovima, ništa se ne menja; ako padnu slike, tekstovi
  // ostaju sačuvani i korisnik može da pokuša samo slike.
  const runSiteAi = async () => {
    if (!draft || siteAiBusy) return;

    setSiteAiBusy(true);
    setSiteAiNotice('');
    setAiNotice('');
    setImageNotice('');

    try {
      setSiteAiStep('text');
      const textRes = await fetch('/api/ai/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: draft.businessName,
          businessType: draft.businessType || presetName(draft.templateId),
          bookingType: bookingTypes.find((type) => type.id === draft.bookingType)?.label ?? draft.bookingType,
        }),
      });
      const text = (await textRes.json()) as Partial<AiSiteContent> & { error?: string };
      if (!textRes.ok) {
        setSiteAiNotice(text.error || 'AI trenutno nije dostupan.');
        return;
      }

      const labels = Array.isArray(text.galleryLabels) ? text.galleryLabels : [];
      let next: SiteDraft = {
        ...draft,
        tagline: text.tagline?.trim() || draft.tagline,
        description: text.description?.trim() || draft.description,
        services: Array.isArray(text.services) && text.services.length
          ? text.services.map((service, index) => ({
              ...service,
              durationMinutes: draft.services[index]?.durationMinutes,
              durationDays: draft.services[index]?.durationDays,
            }))
          : draft.services,
        faq: Array.isArray(text.faq) && text.faq.length ? text.faq : draft.faq,
        // Oznake menjamo samo na praznim pločicama, da ne preimenujemo tuđe slike.
        gallery: draft.gallery.map((item, index) => (!item.imageUrl && labels[index] ? { ...item, label: labels[index] } : item)),
      };

      setSiteAiStep('images');
      const imageRes = await fetch('/api/ai/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: next.businessName,
          businessType: next.businessType || presetName(next.templateId),
          categoryId: next.categoryId,
          labels: next.gallery.map((item) => item.label),
        }),
      });
      const plan = (await imageRes.json()) as SiteImagePlan & { error?: string };

      if (imageRes.ok) {
        next = withImagePlan(next, plan);
        setSiteAiNotice('Sajt je popunjen — tekstovi i slike su spremni. Pregledajte i objavite.');
      } else if (imageRes.status === 503) {
        setSiteAiNotice('Tekstovi su popunjeni. Automatske fotografije još nisu povezane — dodajte ih ručno.');
      } else {
        setSiteAiNotice(plan.error || 'Tekstovi su popunjeni, ali slike nisu dodate. Pokušajte ponovo.');
      }

      setDraft(next);
    } catch {
      setSiteAiNotice('AI trenutno nije dostupan. Pokušajte ponovo.');
    } finally {
      setSiteAiBusy(false);
      setSiteAiStep('text');
    }
  };

  const uploadLogo = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const scale = Math.min(size / bitmap.width, size / bitmap.height);
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(bitmap, Math.round((size - width) / 2), Math.round((size - height) / 2), width, height);
      updateDraft('logoUrl', canvas.toDataURL('image/png'));
      setNotice('Logo je dodat.');
    } catch {
      setNotice('Logo nije mogao da se učita. Probajte PNG ili JPG.');
    }
  };

  const saveToCloud = async (source?: SiteDraft): Promise<string | null> => {
    const client = getSupabaseClient();
    const site = source ?? draft;
    if (!client || !user || !site) return null;

    setCloudBusy(true);
    try {
      if (!cloudSiteId) {
        const { count, error: countError } = await client
          .from('sites')
          .select('id', { count: 'exact' })
          .eq('owner_id', user.id);
        if (countError) {
          setNotice(`Sajt nije sačuvan na nalog: ${translateDbError(countError.message)}`);
          return null;
        }
        const limit = siteLimitForPlan(profile?.plan);
        if ((count ?? 0) >= limit) {
          setNotice(`Plan „${planName(profile?.plan)}“ dozvoljava ${limit} ${limit === 1 ? 'sajt' : 'sajta'}. Nadogradite plan za više.`);
          return null;
        }
      }

      const payload = {
        owner_id: user.id,
        name: site.businessName.trim() || 'Moj sajt',
        slug: site.slug.trim() || `sajt-${Date.now()}`,
        template_id: site.templateId,
        category_id: site.categoryId,
        draft: site,
      };

      const result = cloudSiteId
        ? await client.from('sites').update(payload).eq('id', cloudSiteId).select('id').single()
        : await client.from('sites').insert(payload).select('id').single();

      if (result.error) {
        setNotice(`Sajt nije sačuvan na nalog: ${translateDbError(result.error.message)}`);
        return null;
      }

      setCloudSiteId(result.data.id);
      setNotice('Sajt je sačuvan na vaš nalog.');
      return result.data.id;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Nepoznata greška.';
      setNotice(`Sajt nije sačuvan na nalog: ${message}`);
      return null;
    } finally {
      setCloudBusy(false);
    }
  };

  const publishSite = async () => {
    if (!draft || cloudBusy) return;

    if (!configured || !user) {
      requireAuth('Prijavite se da objavite sajt na javnu adresu.', 'editor');
      return;
    }

    setCloudBusy(true);
    try {
      const siteId = await saveToCloud(draft);
      if (!siteId) return;

      const client = getSupabaseClient();
      const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
      if (!token) {
        requireAuth('Prijavite se da objavite sajt na javnu adresu.', 'editor');
        return;
      }

      const res = await fetch('/api/sites/publish', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId }),
      });
      const data = (await res.json()) as {
        slug?: string;
        draft?: Partial<SiteDraft>;
        imagesAdded?: number;
        error?: string;
      };

      if (!res.ok || !data.slug) {
        setNotice(data.error || 'Sajt nije moguće objaviti.');
        return;
      }

      // Fotografije dodaje server pri objavi (ključ provajdera ne ide u
      // pregledač) — preuzimamo gotov nacrt da uređivač vidi isto što i sajt.
      const ready = data.draft ? normalizeDraft(data.draft) : null;
      if (ready) setDraft(ready);

      setPublishedSlug(data.slug);
      setNotice(data.imagesAdded
        ? `Sajt je objavljen na ${siteUrl(data.slug)}. Dodali smo fotografije — možete ih zameniti u uređivaču.`
        : `Sajt je objavljen na ${siteUrl(data.slug)}.`);
    } catch {
      setNotice('Objava nije uspela. Pokušajte ponovo.');
    } finally {
      setCloudBusy(false);
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      setNotice('Nacrt nije sačuvan. Proverite podešavanja pregledača.');
      return;
    }

    if (configured && user) {
      await saveToCloud();
      return;
    }

    setNotice('Nacrt je sačuvan u ovom pregledaču. Prijavite se da ga sačuvate na nalog.');
  };

  const loadDraft = () => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (!saved) {
        setNotice('Još nemate sačuvan nacrt. Izaberite šablon da biste počeli.');
        return;
      }
      const parsed = normalizeDraft(JSON.parse(saved) as Partial<SiteDraft>);
      if (!parsed) {
        throw new Error('Neispravan nacrt');
      }
      setDraft(parsed);
      setCloudSiteId(null);
      setNotice('Učitali smo vaš poslednji nacrt.');
      setScreen('editor');
    } catch {
      setNotice('Sačuvani nacrt ne može da se učita. Započnite novi sajt.');
    }
  };

  const openCloudSite = (site: SiteRecord) => {
    const parsed = normalizeDraft(site.draft as Partial<SiteDraft>);
    if (!parsed) {
      setNotice('Sačuvani sajt nije moguće učitati.');
      return;
    }
    setDraft(parsed);
    setCloudSiteId(site.id);
    setPublishedSlug(site.status === 'published' ? site.slug : null);
    setBookingMessage('');
    setDomainInfo(null);
    setDomainInput('');
    setDomainNotice('');
    setNotice(`Učitali smo „${site.name}“ sa naloga.`);
    setScreen('editor');
  };

  const handleSignOut = async () => {
    await signOut();
    setCloudSiteId(null);
    setPublishedSlug(null);
    setDomainInfo(null);
    setDomainInput('');
    setDomainNotice('');
    setScreen('home');
    setNotice('Odjavljeni ste.');
  };

  const openBookings = async () => {
    if (configured && authReady && !user) {
      requireAuth('Prijavite se da vidite upite sa svojih sajtova.', 'bookings');
      return;
    }

    setScreen('bookings');
    try {
      const client = getSupabaseClient();
      const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
      const res = await fetch('/api/leads', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as { leads?: LeadRow[] };
        setBookings((data.leads ?? []).map(mapLead));
        return;
      }
      if (res.status === 401) {
        requireAuth('Prijavite se da vidite upite sa svojih sajtova.', 'bookings');
        return;
      }
    } catch (err) {
      console.error('Greška pri učitavanju upita:', err);
    }
    setBookings(readBookings());
  };

  const openOrders = () => {
    if (configured && authReady && !user) {
      requireAuth('Prijavite se da vidite porudžbine sa svojih sajtova.', 'orders');
      return;
    }
    setScreen('orders');
  };

  const handleBooking = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const booking: Booking = {
      id: `${Date.now()}`,
      businessName: draft.businessName,
      clientName: String(formData.get('clientName') ?? ''),
      phone: String(formData.get('clientPhone') ?? ''),
      service: String(formData.get('service') ?? ''),
      date: String(formData.get('date') ?? ''),
      time: String(formData.get('time') ?? ''),
      siteId: cloudSiteId,
      status: 'Novo',
      note: '',
    };

    const saveLocally = () => {
      const nextBookings = [...readBookings(), booking];
      localStorage.setItem(BOOKINGS_KEY, JSON.stringify(nextBookings));
    };

    try {
      const client = getSupabaseClient();
      const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/leads', {
        method: 'POST',
        headers,
        body: JSON.stringify(booking),
      });

      if (res.ok) {
        setBookings((current) => [...current, booking]);
        setBookingMessage('Hvala! Vaš zahtev je poslat biznisu.');
        setBookingCount((current) => current + 1);
        form.reset();
        return;
      }

      saveLocally();
      setBookings((current) => [...current, booking]);
      setBookingMessage('Zahtev je sačuvan u ovom pregledaču (demo režim).');
      setBookingCount((current) => current + 1);
      form.reset();
    } catch (err) {
      console.error('Greška pri slanju upita:', err);
      saveLocally();
      setBookings((current) => [...current, booking]);
      setBookingMessage('Zahtev je sačuvan u ovom pregledaču (demo režim).');
      setBookingCount((current) => current + 1);
      form.reset();
    }
  };

  const toggleBlock = (blockId: BlockId) => {
    if (!draft) return;
    const next = draft.visibleBlocks.includes(blockId)
      ? draft.visibleBlocks.filter((block) => block !== blockId)
      : [...draft.visibleBlocks, blockId];
    updateDraft('visibleBlocks', next);
  };

  const updateWeekDay = (index: number, patch: Partial<DayAvailability>) => {
    if (!draft) return;
    updateDraft('availability', {
      ...draft.availability,
      week: draft.availability.week.map((day, i) => i === index ? { ...day, ...patch } : day),
    });
  };

  const addBlockedDate = () => {
    if (!draft || !blockedDateInput) return;
    if (draft.availability.blockedDates.includes(blockedDateInput)) {
      setBlockedDateInput('');
      return;
    }
    updateDraft('availability', {
      ...draft.availability,
      blockedDates: [...draft.availability.blockedDates, blockedDateInput].sort(),
    });
    setBlockedDateInput('');
  };

  const removeBlockedDate = (value: string) => {
    if (!draft) return;
    updateDraft('availability', {
      ...draft.availability,
      blockedDates: draft.availability.blockedDates.filter((date) => date !== value),
    });
  };

  // Generički šablon se prikazuje kao posebna kartica, ne u mreži preseta.
  const templatesInCategory = (categoryFilter === 'all'
    ? presets
    : presets.filter((preset) => preset.categoryId === categoryFilter))
    .filter((preset) => preset.templateId !== 'custom');
  const visiblePresets = categoryFilter === 'all' && !showAllTemplates
    ? FEATURED_TEMPLATES
        .map((id) => templatesInCategory.find((preset) => preset.templateId === id))
        .filter((preset): preset is SiteDraft => Boolean(preset))
    : templatesInCategory;
  const showCustomCard = categoryFilter === 'all' || categoryFilter === 'other';
  const presetCount = presets.filter((preset) => preset.templateId !== 'custom').length;
  const templateBadge = categoryFilter === 'all'
    ? showAllTemplates ? `${presetCount} šablona` : `Izdvojeno ${visiblePresets.length} od ${presetCount}`
    : `${visiblePresets.length} u kategoriji`;

  return (
    <main className="min-h-screen bg-[#f7f7f5] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-3.5 md:px-8">
          <button className="flex items-center gap-3 text-left" onClick={() => { setScreen('home'); setNotice(''); }}>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-950 text-sm font-black text-white">Di</span>
            <span>
              <span className="block text-lg font-black tracking-tight">DiV<span className="text-indigo-600">.ai</span></span>
              <span className="hidden text-[11px] font-medium text-slate-500 sm:block">Web sajtovi i aplikacije za biznise</span>
            </span>
          </button>
          <nav className="hidden items-center gap-1 rounded-2xl bg-slate-100 p-1 text-xs font-bold sm:flex sm:text-sm">
            <button onClick={() => { setScreen('home'); setNotice(''); }} className={`rounded-xl px-3 py-2 transition ${screen === 'home' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>Početna</button>
            <button onClick={() => setScreen('pricing')} className={`rounded-xl px-3 py-2 transition ${screen === 'pricing' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>Cenovnik</button>
            <button onClick={openBookings} className={`rounded-xl px-3 py-2 transition ${screen === 'bookings' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>Upiti</button>
            {user && (
              <button onClick={() => setScreen('analytics')} className={`rounded-xl px-3 py-2 transition ${screen === 'analytics' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>Statistika</button>
            )}
            {user && (
              <button onClick={openOrders} className={`rounded-xl px-3 py-2 transition ${screen === 'orders' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>Porudžbine</button>
            )}
          </nav>
          <div className="flex items-center gap-2">
            {screen === 'editor' && (
              <button onClick={() => void saveDraft()} disabled={cloudBusy} className="rounded-xl bg-slate-950 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-60 sm:px-4 sm:text-sm">
                {cloudBusy ? 'Čuvam…' : configured && user ? 'Sačuvaj na nalog' : 'Sačuvaj nacrt'}
              </button>
            )}
            {screen === 'editor' && configured && user && (
              <button onClick={() => void publishSite()} disabled={cloudBusy} className="rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-60 sm:px-4 sm:text-sm">
                {publishedSlug ? 'Ažuriraj sajt' : 'Objavi sajt'}
              </button>
            )}
            {screen === 'editor' && publishedSlug && (
              <>
                <a href={siteUrl(publishedSlug)} target="_blank" rel="noreferrer" className="hidden rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 sm:inline-flex">
                  Otvori sajt ↗
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    const url = siteUrl(publishedSlug);
                    try {
                      await navigator.clipboard.writeText(url);
                      setNotice('Link sajta je kopiran.');
                    } catch {
                      setNotice(url);
                    }
                  }}
                  className="hidden rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:inline-flex"
                >
                  Kopiraj link
                </button>
              </>
            )}
            {authReady && user ? (
              <button onClick={() => setScreen('account')} className={`flex items-center gap-2 rounded-xl border p-1.5 pr-2 transition ${screen === 'account' ? 'border-indigo-200 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-950 text-xs font-black text-white">
                  {(profile?.full_name || user.email || '?').slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block max-w-[120px] truncate text-[11px] font-black text-slate-800">{profile?.full_name || user.email}</span>
                  <span className="block text-[10px] font-semibold text-slate-500">{planName(profile?.plan)}</span>
                </span>
              </button>
            ) : (
              <button onClick={() => requireAuth('Prijavite se da sačuvate sajtove i upravljate pretplatom.', 'home')} className="rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700">
                Prijava
              </button>
            )}
          </div>
        </div>
      </header>

      {screen === 'home' && (
        <div className="mx-auto max-w-6xl px-5 pb-20 pt-12 md:px-8 md:pt-20">
          <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 px-6 py-12 text-white md:px-14 md:py-16">
            <div className="pointer-events-none absolute -right-20 -top-28 h-96 w-96 rounded-full bg-indigo-600/30 blur-[100px]" />
            <div className="pointer-events-none absolute -bottom-40 left-1/3 h-80 w-80 rounded-full bg-rose-500/20 blur-[100px]" />
            <div className="relative grid gap-12 md:grid-cols-[1.1fr_0.9fr] md:items-center">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Bez komplikacija. Gotovo za nekoliko minuta.
                </span>
                <h1 className="mt-6 max-w-2xl text-4xl font-black leading-[1.08] tracking-tight md:text-6xl">Sajt spreman za <span className="text-indigo-300">svaki biznis.</span></h1>
                <p className="mt-5 max-w-xl text-sm leading-7 text-slate-300 md:text-base">Izaberite delatnost, unesite svoje podatke i prilagodite blokove. Za nekoliko minuta imate pregled sajta sa formom za upite ili zakazivanje.</p>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a href="#templates" className="rounded-xl bg-white px-5 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-indigo-100">Izaberi šablon <span aria-hidden="true">→</span></a>
                  <button onClick={() => setScreen('pricing')} className="rounded-xl border border-white/20 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/10">Cenovnik i planovi</button>
                  <button onClick={loadDraft} className="rounded-xl border border-white/20 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/10">Učitaj nacrt</button>
                </div>
                {notice && <p role="status" className="mt-4 text-sm text-indigo-200">{notice}</p>}
              </div>
              <div className="relative mx-auto w-full max-w-md rounded-[1.75rem] border border-white/10 bg-white/10 p-3 shadow-2xl backdrop-blur">
                <div className="overflow-hidden rounded-[1.2rem] bg-[#fcfaf8] text-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3"><span className="text-xs font-black">Studio Lena</span><span className="text-[10px] text-slate-500">Početna&nbsp;&nbsp; Usluge&nbsp;&nbsp; Kontakt</span></div>
                  <div className="px-6 py-9 text-center" style={{ background: 'linear-gradient(135deg, #f4e8e7, #fcfaf8)' }}>
                    <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-rose-800">Vaš trenutak za sebe</span>
                    <h2 className="mt-3 text-3xl font-black tracking-tight">Vreme je da<br />zablistate.</h2>
                    <p className="mx-auto mt-3 max-w-[220px] text-[10px] leading-5 text-slate-600">Nega, stil i dobra energija — sve na jednom mestu.</p>
                    <span className="mt-5 inline-block rounded-full bg-rose-800 px-4 py-2 text-[9px] font-bold text-white">Zakaži termin</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-4"><div className="h-16 rounded-xl bg-[#f3eeee]"/><div className="h-16 rounded-xl bg-[#f3eeee]"/></div>
                </div>
                <div className="absolute -bottom-4 -left-5 rounded-2xl bg-white px-4 py-3 shadow-xl"><p className="text-[10px] font-bold text-emerald-700">● spremno za mobilni</p><p className="mt-1 text-[9px] text-slate-500">Pregled uživo dok uređujete</p></div>
              </div>
            </div>
          </section>

          <section id="templates" className="scroll-mt-24 pt-16">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.17em] text-indigo-700">Počnite od šablona</p>
                <h2 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">Čime se bavite?</h2>
                <p className="mt-2 text-sm text-slate-500">Izaberite delatnost, pa šablon koji vam odgovara. Ako vaše delatnosti nema na listi, napravite sajt za nju u nekoliko klikova.</p>
              </div>
              <span className="w-fit rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-500">{templateBadge}</span>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <button onClick={() => { setCategoryFilter('all'); setShowAllTemplates(false); }} className={`rounded-full px-4 py-2 text-xs font-bold transition ${categoryFilter === 'all' ? 'bg-slate-950 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>Sve delatnosti</button>
              {categories.map((category) => {
                const count = presets.filter((preset) => preset.categoryId === category.id).length;
                return (
                  <button key={category.id} onClick={() => { setCategoryFilter(category.id); setShowAllTemplates(false); }} className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${categoryFilter === category.id ? 'bg-slate-950 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
                    <SiteIcon name={categoryIcon(category.id)} className="h-3.5 w-3.5" />
                    <span>{category.label}</span>
                    <span className={`text-[10px] font-bold ${categoryFilter === category.id ? 'text-white/60' : 'text-slate-400'}`}>{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-7 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {showCustomCard && (
                <article className="flex flex-col overflow-hidden rounded-3xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 p-6 transition hover:-translate-y-1 hover:border-indigo-400 hover:shadow-xl">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-indigo-600 shadow-sm"><SiteIcon name="sparkles" className="h-5 w-5" /></span>
                  <h3 className="mt-4 text-lg font-black tracking-tight">Druga delatnost</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    Vaš biznis nije na listi? Unesite naziv i delatnost — pripremićemo strukturu koju dalje uređujete.
                  </p>
                  <button onClick={() => setCustomOpen(true)} className="mt-auto pt-5 text-left text-xs font-extrabold text-indigo-700 transition hover:text-indigo-900">
                    Napravi svoj sajt <span aria-hidden="true">→</span>
                  </button>
                </article>
              )}
              {visiblePresets.map((preset) => {
                const category = categories.find((item) => item.id === preset.categoryId);
                return (
                  <TemplateCard
                    key={preset.templateId}
                    eyebrow={category?.label ?? ''}
                    title={presetName(preset.templateId)}
                    description={preset.description}
                    color={preset.accentColor}
                    icon={siteIconFor(preset)}
                    preview={preset.businessName}
                    bookingType={bookingTypes.find((type) => type.id === preset.bookingType)?.label ?? ''}
                    layout={preset.layoutId}
                    onChoose={() => openTemplate(preset.templateId)}
                  />
                );
              })}
            </div>

            {categoryFilter === 'all' && (
              <div className="mt-7 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllTemplates((current) => !current)}
                  className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-xs font-extrabold text-slate-700 transition hover:border-slate-900 hover:text-slate-950"
                >
                  {showAllTemplates ? 'Prikaži samo izdvojene' : `Prikaži svih ${presetCount} šablona`}
                </button>
              </div>
            )}
          </section>

          <section className="mt-12 grid gap-3 rounded-3xl border border-slate-200 bg-white p-5 sm:grid-cols-3 sm:p-7">
            <Feature icon="1" title="Izaberite delatnost" text="Krećete od strukture prilagođene vašem poslu." />
            <Feature icon="2" title="Unesite svoje podatke" text="Unesite podatke ili pustite AI da predloži tekstove, pa doradite." />
            <Feature icon="3" title="Pregledajte i sačuvajte" text="Sačuvajte na nalog ili u pregledaču i nastavite kasnije." />
          </section>

          <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.17em] text-indigo-700">Mesečno održavanje</p>
                <h2 className="mt-2 text-2xl font-black tracking-tight">Jedna cena, sve uključeno.</h2>
                <p className="mt-2 text-sm text-slate-500">Hosting, izmene, podrška i zakazivanje — bez skrivenih troškova.</p>
              </div>
              <button onClick={() => setScreen('pricing')} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-indigo-700">Pogledaj cenovnik <span aria-hidden="true">→</span></button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {PLANS.map((plan) => (
                <div key={plan.id} className={`rounded-2xl border p-4 ${plan.highlighted ? 'border-indigo-200 bg-indigo-50/50' : 'border-slate-100 bg-slate-50'}`}>
                  <p className="text-xs font-black text-slate-800">{plan.name}</p>
                  <p className="mt-1 text-xl font-black">{plan.monthly} € <span className="text-[10px] font-semibold text-slate-500">/ mes</span></p>
                  <p className="mt-1 text-[11px] leading-5 text-slate-500">{plan.tagline}</p>
                </div>
              ))}
            </div>
          </section>

          <footer className="mt-10 flex flex-col items-center gap-3 border-t border-slate-200 pt-6 text-center text-xs text-slate-400 sm:flex-row sm:justify-between sm:text-left">
            <p>Sajtovi se čuvaju na vašem nalogu, a upiti iz forme stižu u vaš panel.</p>
            <nav className="flex items-center gap-4 font-bold text-slate-500">
              <a href="/uslovi" className="hover:text-slate-900">Uslovi korišćenja</a>
              <a href="/privatnost" className="hover:text-slate-900">Privatnost</a>
              <a href="mailto:podrska@div.ai" className="hover:text-slate-900">Kontakt</a>
            </nav>
          </footer>
        </div>
      )}

      {screen === 'editor' && draft && (
        <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-5 md:px-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button aria-label="Nazad na izbor šablona" onClick={() => setScreen('home')} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-lg transition hover:bg-slate-100">←</button>
              <div><p className="text-xs font-bold text-indigo-700">UREĐIVAČ ŠABLONA</p><h1 className="text-lg font-black">Prilagodite svoj sajt</h1></div>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden rounded-full bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 sm:inline-flex">● Pregled uživo</span>
              <span className="hidden rounded-full bg-white px-3 py-2 text-[10px] font-bold text-slate-500 ring-1 ring-slate-200 md:inline-flex">
                {cloudSiteId ? 'Na nalogu' : configured && user ? 'Nije na nalogu' : 'Lokalni nacrt'}
              </span>
              <button onClick={() => void saveDraft()} disabled={cloudBusy} className="rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-60">
                {cloudBusy ? 'Čuvam…' : configured && user ? 'Sačuvaj na nalog' : 'Sačuvaj nacrt'}
              </button>
            </div>
          </div>

          {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</p>}

          <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
            <aside className="space-y-4">
              <EditorCard title="Osnovni podaci" subtitle="Informacije koje će posetioci videti na sajtu.">
                <Field label="Naziv biznisa" value={draft.businessName} onChange={(value) => updateDraft('businessName', value)} />
                <Field label="Kratka poruka" value={draft.tagline} onChange={(value) => updateDraft('tagline', value)} />
                <label className="block text-xs font-bold text-slate-600">Opis biznisa<textarea rows={3} value={draft.description} onChange={(event) => updateDraft('description', event.target.value)} className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white" /></label>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Telefon" value={draft.phone} onChange={(value) => updateDraft('phone', value)} />
                  <Field label="Email" value={draft.email} onChange={(value) => updateDraft('email', value)} type="email" />
                </div>
                <Field label="Adresa" value={draft.address} onChange={(value) => updateDraft('address', value)} />
                <Field label="Poddomen (demo)" value={draft.slug} onChange={(value) => updateDraft('slug', value.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'))} />
                <label className="block text-xs font-bold text-slate-600">Način zakazivanja<select value={draft.bookingType} onChange={(event) => updateDraft('bookingType', event.target.value as BookingType)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-400 focus:bg-white">{bookingTypes.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}</select></label>
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <label htmlFor="accent-color" className="text-xs font-bold text-slate-600">Boja sajta</label>
                  <div className="flex items-center gap-2"><span className="font-mono text-xs text-slate-500">{draft.accentColor}</span><input id="accent-color" type="color" value={draft.accentColor} onChange={(event) => updateDraft('accentColor', event.target.value)} className="h-8 w-10 cursor-pointer rounded-lg border-0 bg-transparent" /></div>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <div>
                    <p className="text-xs font-bold text-slate-600">Logo</p>
                    <p className="mt-0.5 text-[10px] leading-4 text-slate-400">{draft.logoUrl ? 'Vaš logo se prikazuje u zaglavlju' : 'Bez loga — automatski se prave inicijali'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {draft.logoUrl && <img src={draft.logoUrl} alt="Logo" className="h-8 w-8 rounded-lg border border-slate-200 bg-white object-contain" />}
                    <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50">
                      {draft.logoUrl ? 'Zameni' : 'Dodaj'}
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(event) => { void uploadLogo(event.target.files?.[0]); event.target.value = ''; }} />
                    </label>
                    {draft.logoUrl && <button type="button" onClick={() => updateDraft('logoUrl', undefined)} className="text-[10px] font-bold text-rose-600 hover:underline">Ukloni</button>}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 px-3 py-2.5"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Adresa sajta</p><p className="mt-1 break-all text-sm font-semibold text-indigo-700">{siteUrl(draft.slug).replace(/^https?:\/\//, '')}</p></div>
              </EditorCard>

              <EditorCard title="Dizajn sajta" subtitle="Isti tekst, potpuno drugačiji izgled.">
                <div className="space-y-2">
                  {LAYOUTS.map((layout) => {
                    const active = (draft.layoutId ?? 'classic') === layout.id;
                    return (
                      <button
                        key={layout.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateDraft('layoutId', layout.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition ${active ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`}
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-slate-800">{layout.label}</span>
                          <span className="mt-0.5 block text-[10px] leading-4 text-slate-500">{layout.note}</span>
                        </span>
                        <span className={`h-3 w-3 shrink-0 rounded-full border ${active ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300'}`} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] leading-4 text-slate-400">Dizajn menja raspored i tipografiju, ali ne dira tekstove, usluge ni termine.</p>
              </EditorCard>

              <EditorCard title="Fotografije" subtitle="Naslovna i galerija — vaše slike ili AI predlog.">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                      {draft.heroImageUrl
                        ? <img src={draft.heroImageUrl} alt="Naslovna fotografija" className="h-full w-full object-cover" />
                        : <span className="px-2 text-center text-[9px] font-semibold leading-3 text-slate-400">Bez naslovne</span>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-700">Naslovna fotografija</p>
                      <p className="mt-0.5 text-[10px] leading-4 text-slate-500">Preporuka 1600 × 900 px, do 4 MB.</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className={`cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50 ${photoBusy ? 'pointer-events-none opacity-60' : ''}`}>
                          {photoBusy === 'hero' ? 'Šaljem…' : draft.heroImageUrl ? 'Zameni' : 'Dodaj'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            disabled={photoBusy !== null}
                            onChange={(event) => { void uploadPhoto(event.target.files?.[0], 'hero'); event.target.value = ''; }}
                          />
                        </label>
                        {draft.heroImageUrl && (
                          <button type="button" onClick={() => removePhoto('hero')} disabled={photoBusy !== null} className="text-[10px] font-bold text-rose-600 hover:underline disabled:opacity-60">Ukloni</button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {draft.gallery.map((item, index) => (
                    <div key={index} className="rounded-xl border border-slate-200 bg-white p-2.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-400">
                          {item.imageUrl
                            ? <img src={item.imageUrl} alt={item.label || `Fotografija ${index + 1}`} className="h-full w-full object-cover" />
                            : index + 1}
                        </div>
                        <label className="block min-w-0 flex-1 text-[10px] font-bold text-slate-600">
                          Oznaka fotografije
                          <input
                            value={item.label}
                            maxLength={24}
                            onChange={(event) => updateGalleryLabel(index, event.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white"
                          />
                        </label>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className={`cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50 ${photoBusy ? 'pointer-events-none opacity-60' : ''}`}>
                          {photoBusy === `gallery-${index}` ? 'Šaljem…' : item.imageUrl ? 'Zameni' : 'Dodaj fotografiju'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            disabled={photoBusy !== null}
                            onChange={(event) => { void uploadPhoto(event.target.files?.[0], index); event.target.value = ''; }}
                          />
                        </label>
                        {item.imageUrl && (
                          <button type="button" onClick={() => removePhoto(index)} disabled={photoBusy !== null} className="text-[10px] font-bold text-rose-600 hover:underline disabled:opacity-60">Ukloni</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[10px] leading-4 text-slate-400">Fotografije se čuvaju uz vaš nalog. AI popunjava samo prazna mesta i ne dira vaše slike.</p>
                {photoNotice && (
                  <p role="status" className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-semibold leading-5 text-slate-600">{photoNotice}</p>
                )}
              </EditorCard>

              <EditorCard title="Sopstveni domen" subtitle="Svoj domen možete povezati odmah ili kasnije. Besplatna adresa ostaje kao rezerva.">
                <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{sitesDomainReady ? 'Besplatna adresa' : 'Adresa sajta'}</p>
                  <p className="mt-1 break-all text-sm font-semibold text-indigo-700">{siteUrl(draft.slug).replace(/^https?:\/\//, '')}</p>
                  {!sitesDomainReady && (
                    <p className="mt-1 text-[10px] leading-4 text-slate-400">Besplatan poddomen se uključuje kada platforma poveže svoj domen; do tada sajt radi na ovoj adresi.</p>
                  )}
                </div>

                {!cloudSiteId ? (
                  <p className="text-[11px] leading-5 text-slate-500">Sačuvajte sajt na nalog da biste povezali sopstveni domen.</p>
                ) : domainInfo ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="break-all text-sm font-bold text-slate-800">{domainInfo.domain}</p>
                      <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${domainInfo.verified && !domainInfo.misconfigured ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                        {domainInfo.verified && !domainInfo.misconfigured ? 'Aktivan' : 'Čeka DNS'}
                      </span>
                    </div>
                    {!(domainInfo.verified && !domainInfo.misconfigured) && (
                      <div className="mt-2 space-y-1 text-[10px] leading-4 text-slate-500">
                        <p>Kod registrara podesite:</p>
                        <p><span className="font-bold text-slate-700">CNAME</span> <code className="break-all rounded bg-slate-100 px-1">{domainInfo.cname}</code></p>
                        <p><span className="font-bold text-slate-700">A (za koren)</span> <code className="rounded bg-slate-100 px-1">{domainInfo.aRecords[0]}</code></p>
                        <p>Provera obično traje od nekoliko minuta do par sati.</p>
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <button type="button" onClick={() => void refreshDomain()} disabled={domainBusy} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">
                        {domainBusy ? 'Proveravam…' : 'Proveri'}
                      </button>
                      <button type="button" onClick={() => void disconnectDomain()} disabled={domainBusy} className="text-[10px] font-bold text-rose-600 hover:underline disabled:opacity-60">
                        Ukloni domen
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      Vaš domen
                      <input
                        value={domainInput}
                        onChange={(event) => setDomainInput(event.target.value)}
                        placeholder="vasbiznis.rs"
                        autoComplete="off"
                        spellCheck={false}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void connectDomain()}
                      disabled={domainBusy || !domainInput.trim()}
                      className="mt-2 w-full rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-xs font-extrabold text-indigo-700 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {domainBusy ? 'Povezujem…' : 'Poveži domen'}
                    </button>
                  </div>
                )}

                {domainNotice && (
                  <p role="status" className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-semibold leading-5 text-slate-600">{domainNotice}</p>
                )}
                <p className="text-[10px] leading-4 text-slate-400">Domen proradi kada objavite sajt. Besplatna adresa ostaje kao rezerva, a domen možete ukloniti u svakom trenutku.</p>
              </EditorCard>

              <EditorCard title="AI asistent" subtitle="Popunite ceo sajt jednim klikom.">
                <p className="text-[11px] leading-5 text-slate-500">
                  AI piše naslov, opis, tri usluge, česta pitanja i oznake galerije, pa dodaje slike tamo gde ih još nema. Sve posle možete izmeniti.
                </p>
                <button
                  type="button"
                  onClick={() => void runSiteAi()}
                  disabled={siteAiBusy || aiBusy || imageBusy}
                  className="mt-3 w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {siteAiBusy ? (siteAiStep === 'images' ? 'Dodajem slike…' : 'Pišem tekstove…') : 'Popuni ceo sajt AI-jem'}
                </button>
                <p className="mt-1.5 text-center text-[10px] text-slate-400">Tekstovi + slike · gotovo za nekoliko sekundi</p>
                {siteAiNotice && (
                  <p role="status" className="mt-2 rounded-xl bg-indigo-50 px-3 py-2 text-[11px] font-semibold leading-5 text-indigo-800">{siteAiNotice}</p>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void runAiAssistant()}
                    disabled={siteAiBusy || aiBusy}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {aiBusy ? 'Pišem…' : 'Samo tekstovi'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void generateImages()}
                    disabled={siteAiBusy || imageBusy}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {imageBusy ? 'Pravim…' : 'Samo slike'}
                  </button>
                </div>
                {aiNotice && (
                  <p role="status" className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-semibold leading-5 text-slate-600">{aiNotice}</p>
                )}
                {imageNotice && (
                  <p role="status" className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-semibold leading-5 text-slate-600">{imageNotice}</p>
                )}
                <p className="mt-2 text-[10px] leading-4 text-slate-400">Delatnost: {draft.businessType || presetName(draft.templateId)}</p>
              </EditorCard>

              <EditorCard title="Blokovi na sajtu" subtitle="Uključite samo sekcije koje su vam potrebne.">
                <div className="space-y-2">
                  {blockOptions.map((block) => {
                    const active = draft.visibleBlocks.includes(block.id);
                    return <button key={block.id} type="button" aria-pressed={active} onClick={() => toggleBlock(block.id)} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${active ? 'border-indigo-200 bg-indigo-50/70' : 'border-slate-100 bg-slate-50 opacity-70 hover:opacity-100'}`}>
                      <span className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${active ? 'bg-indigo-600' : 'bg-slate-300'}`}><span className={`h-4 w-4 rounded-full bg-white transition ${active ? 'translate-x-4' : ''}`} /></span>
                      <span><span className="block text-xs font-extrabold text-slate-800">{block.label}</span><span className="mt-0.5 block text-[10px] text-slate-500">{block.description}</span></span>
                    </button>;
                  })}
                </div>
              </EditorCard>

              <EditorCard title="Radno vreme" subtitle="Podesite vreme prikazano u pregledu sajta.">
                <Field label="Ponedeljak – petak" value={draft.hours.weekdays} onChange={(value) => updateDraft('hours', { ...draft.hours, weekdays: value })} />
                <Field label="Subota" value={draft.hours.saturday} onChange={(value) => updateDraft('hours', { ...draft.hours, saturday: value })} />
                <Field label="Nedelja" value={draft.hours.sunday} onChange={(value) => updateDraft('hours', { ...draft.hours, sunday: value })} />
              </EditorCard>

              <EditorCard title="Dostupnost i termini" subtitle="Odredite kada klijenti mogu da zakažu i koliko traje termin.">
                <div className="space-y-1.5">
                  {draft.availability.week.map((day, index) => (
                    <div key={WEEKDAY_LABELS[index]} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-pressed={day.open}
                          aria-label={`${WEEKDAY_FULL[index]} ${day.open ? 'otvoreno' : 'zatvoreno'}`}
                          onClick={() => updateWeekDay(index, { open: !day.open })}
                          className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${day.open ? 'bg-indigo-600' : 'bg-slate-300'}`}
                        >
                          <span className={`h-4 w-4 rounded-full bg-white transition ${day.open ? 'translate-x-4' : ''}`} />
                        </button>
                        <span className="w-20 shrink-0 text-[11px] font-bold text-slate-700">{WEEKDAY_FULL[index]}</span>
                        {day.open ? (
                          <div className="ml-auto flex items-center gap-1">
                            <input
                              type="time"
                              aria-label={`Početak – ${WEEKDAY_FULL[index]}`}
                              value={day.start}
                              onChange={(event) => updateWeekDay(index, { start: event.target.value })}
                              className="w-[76px] rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-semibold outline-none focus:border-indigo-400"
                            />
                            <span className="text-[10px] text-slate-400">–</span>
                            <input
                              type="time"
                              aria-label={`Kraj – ${WEEKDAY_FULL[index]}`}
                              value={day.end}
                              onChange={(event) => updateWeekDay(index, { end: event.target.value })}
                              className="w-[76px] rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-semibold outline-none focus:border-indigo-400"
                            />
                          </div>
                        ) : (
                          <span className="ml-auto text-[10px] font-bold uppercase tracking-wide text-slate-400">Zatvoreno</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-bold text-slate-600">
                    Dužina termina
                    <select
                      value={draft.availability.slotMinutes}
                      onChange={(event) => updateDraft('availability', { ...draft.availability, slotMinutes: Number(event.target.value) })}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-400 focus:bg-white"
                    >
                      {SLOT_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-slate-600">
                    Pauza između
                    <select
                      value={draft.availability.bufferMinutes}
                      onChange={(event) => updateDraft('availability', { ...draft.availability, bufferMinutes: Number(event.target.value) })}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-400 focus:bg-white"
                    >
                      {BUFFER_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{minutes === 0 ? 'Bez pauze' : `${minutes} min`}</option>)}
                    </select>
                  </label>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Blokirani datumi</p>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="date"
                      aria-label="Datum za blokiranje"
                      value={blockedDateInput}
                      min={toISODate(new Date())}
                      onChange={(event) => setBlockedDateInput(event.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold outline-none focus:border-indigo-400"
                    />
                    <button
                      type="button"
                      onClick={addBlockedDate}
                      disabled={!blockedDateInput}
                      className="rounded-lg bg-slate-950 px-3 py-2 text-[11px] font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Dodaj
                    </button>
                  </div>
                  {draft.availability.blockedDates.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {draft.availability.blockedDates.map((date) => (
                        <span key={date} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                          {date}
                          <button type="button" aria-label={`Ukloni blokadu ${date}`} onClick={() => removeBlockedDate(date)} className="text-rose-500 hover:text-rose-700">×</button>
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="mt-2 text-[10px] leading-4 text-slate-400">Blokirani dani se ne prikazuju kao slobodni u kalendaru.</p>
                </div>

                <button
                  type="button"
                  onClick={() => downloadIcs(draft)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  Preuzmi kalendar (.ics)
                </button>
                <p className="text-[10px] leading-4 text-slate-400">Fajl se otvara u Google, Apple ili Outlook kalendaru i prikazuje radno vreme naredna 3 meseca.</p>
              </EditorCard>

              <EditorCard title="Usluge" subtitle="Ove stavke se prikazuju na sajtu i u formi.">
                <div className="space-y-3">
                  {draft.services.map((service, index) => <div key={`${draft.templateId}-${index}`} className="rounded-2xl border border-slate-200 p-3">
                    <div className="mb-2 flex items-center justify-between"><label className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">Usluga {index + 1}</label><button type="button" disabled={draft.services.length <= 1} aria-label={`Ukloni uslugu ${index + 1}`} onClick={() => updateDraft('services', draft.services.filter((_, i) => i !== index))} className="text-[10px] font-bold text-rose-600 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-30">Ukloni</button></div>
                    <input aria-label={`Naziv usluge ${index + 1}`} value={service.name} onChange={(event) => updateDraft('services', draft.services.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} className="w-full border-b border-slate-100 pb-2 text-sm font-bold outline-none focus:border-indigo-300" />
                    <textarea aria-label={`Opis usluge ${index + 1}`} rows={2} value={service.description} onChange={(event) => updateDraft('services', draft.services.map((item, i) => i === index ? { ...item, description: event.target.value } : item))} className="mt-2 w-full resize-y text-xs leading-5 text-slate-500 outline-none focus:text-slate-800" />
                    <input aria-label={`Cena usluge ${index + 1}`} value={service.price} onChange={(event) => updateDraft('services', draft.services.map((item, i) => i === index ? { ...item, price: event.target.value } : item))} className="mt-1 w-full rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-bold text-indigo-700 outline-none focus:ring-1 focus:ring-indigo-300" />
                  </div>)}
                  <button type="button" onClick={() => updateDraft('services', [...draft.services, { name: 'Nova usluga', description: 'Dodajte kratak opis usluge.', price: 'Po dogovoru' }])} className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700">+ Dodaj uslugu</button>
                </div>
              </EditorCard>

              {(draft.categoryId === 'retail' || draft.products.length > 0) && (
                <EditorCard title="Proizvodi" subtitle="Katalog sa cenama. Kupac dodaje u korpu i poručuje sa sajta.">
                  <div className="space-y-3">
                    {draft.products.length === 0 && (
                      <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-500">
                        Dodajte prvi proizvod — slika, cena i kratak opis. Korpa se uključuje sama.
                      </p>
                    )}

                    {draft.products.map((product, index) => (
                      <div key={product.id} className="rounded-2xl border border-slate-200 p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">Proizvod {index + 1}</label>
                          <button type="button" aria-label={`Ukloni proizvod ${index + 1}`} onClick={() => removeProduct(product.id)} className="text-[10px] font-bold text-rose-600 hover:text-rose-800">Ukloni</button>
                        </div>

                        <div className="mb-3 flex items-center gap-2.5">
                          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                            {product.imageUrl
                              ? <img src={product.imageUrl} alt="" className="h-full w-full object-cover" />
                              : <span className="flex h-full w-full items-center justify-center text-base" aria-hidden="true">{draft.icon}</span>}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className={`cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50 ${photoBusy ? 'pointer-events-none opacity-60' : ''}`}>
                              {photoBusy === `product-${product.id}` ? 'Šaljem…' : product.imageUrl ? 'Zameni sliku' : 'Dodaj sliku'}
                              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={photoBusy !== null} onChange={(event) => { void uploadProductPhoto(event.target.files?.[0], product.id); event.currentTarget.value = ''; }} />
                            </label>
                            {product.imageUrl && (
                              <button type="button" onClick={() => updateProduct(product.id, { imageUrl: undefined })} disabled={photoBusy !== null} className="text-[10px] font-bold text-rose-600 hover:underline disabled:opacity-60">Ukloni sliku</button>
                            )}
                          </div>
                        </div>

                        <input aria-label={`Naziv proizvoda ${index + 1}`} value={product.name} onChange={(event) => updateProduct(product.id, { name: event.target.value })} className="w-full border-b border-slate-100 pb-2 text-sm font-bold outline-none focus:border-indigo-300" />
                        <textarea aria-label={`Opis proizvoda ${index + 1}`} rows={2} value={product.description} onChange={(event) => updateProduct(product.id, { description: event.target.value })} placeholder="Kratak opis (opciono)" className="mt-2 w-full resize-y text-xs leading-5 text-slate-500 outline-none focus:text-slate-800" />

                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <label className="block text-[10px] font-bold text-slate-600">
                            Cena (RSD)
                            <input
                              type="number"
                              min={0}
                              step={10}
                              inputMode="numeric"
                              aria-label={`Cena proizvoda ${index + 1}`}
                              value={product.price || ''}
                              onChange={(event) => updateProduct(product.id, { price: Math.max(0, Math.round(Number(event.target.value) || 0)) })}
                              className="mt-1 w-full rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-bold text-indigo-700 outline-none focus:ring-1 focus:ring-indigo-300"
                            />
                          </label>
                          <label className="block text-[10px] font-bold text-slate-600">
                            Oznaka
                            <select
                              aria-label={`Oznaka proizvoda ${index + 1}`}
                              value={product.badge ?? ''}
                              onChange={(event) => updateProduct(product.id, { badge: event.target.value || undefined })}
                              className="mt-1 w-full rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 outline-none focus:ring-1 focus:ring-indigo-300"
                            >
                              <option value="">Bez oznake</option>
                              <option value="Novo">Novo</option>
                              <option value="Akcija">Akcija</option>
                              <option value="Bestseler">Bestseler</option>
                              <option value="Ručni rad">Ručni rad</option>
                            </select>
                          </label>
                        </div>

                        <label className="mt-2 flex items-center gap-2 text-[10px] font-bold text-slate-600">
                          <input
                            type="checkbox"
                            checked={product.inStock !== false}
                            onChange={(event) => updateProduct(product.id, { inStock: event.target.checked })}
                            className="h-3.5 w-3.5"
                          />
                          Dostupno za poručivanje
                        </label>
                      </div>
                    ))}

                    <button type="button" onClick={addProduct} className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700">+ Dodaj proizvod</button>
                    <p className="text-[10px] leading-4 text-slate-400">Porudžbine stižu u panel „Porudžbine“. Cena 0 znači „po dogovoru“ — takav proizvod nema dugme za korpu.</p>
                  </div>
                </EditorCard>
              )}

              <EditorCard title="Recenzije" subtitle="Utisci koji grade poverenje.">
                <div className="space-y-3">
                  {draft.reviews.map((review, index) => <div key={`${draft.templateId}-review-${index}`} className="rounded-2xl border border-slate-200 p-3">
                    <div className="mb-2 flex items-center justify-between"><label className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">Recenzija {index + 1}</label><button type="button" disabled={draft.reviews.length <= 1} aria-label={`Ukloni recenziju ${index + 1}`} onClick={() => updateDraft('reviews', draft.reviews.filter((_, i) => i !== index))} className="text-[10px] font-bold text-rose-600 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-30">Ukloni</button></div>
                    <input aria-label={`Ime recenzije ${index + 1}`} value={review.name} onChange={(event) => updateDraft('reviews', draft.reviews.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} className="w-full border-b border-slate-100 pb-2 text-sm font-bold outline-none focus:border-indigo-300" />
                    <textarea aria-label={`Tekst recenzije ${index + 1}`} rows={2} value={review.text} onChange={(event) => updateDraft('reviews', draft.reviews.map((item, i) => i === index ? { ...item, text: event.target.value } : item))} className="mt-2 w-full resize-y text-xs leading-5 text-slate-500 outline-none focus:text-slate-800" />
                  </div>)}
                  <button type="button" onClick={() => updateDraft('reviews', [...draft.reviews, { name: 'Novi klijent', text: 'Odlično iskustvo, sve preporuke.', rating: 5 }])} className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700">+ Dodaj recenziju</button>
                </div>
              </EditorCard>

              <EditorCard title="Česta pitanja" subtitle="Odgovori koji smanjuju broj poziva.">
                <div className="space-y-3">
                  {draft.faq.map((item, index) => <div key={`${draft.templateId}-faq-${index}`} className="rounded-2xl border border-slate-200 p-3">
                    <div className="mb-2 flex items-center justify-between"><label className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">Pitanje {index + 1}</label><button type="button" disabled={draft.faq.length <= 1} aria-label={`Ukloni pitanje ${index + 1}`} onClick={() => updateDraft('faq', draft.faq.filter((_, i) => i !== index))} className="text-[10px] font-bold text-rose-600 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-30">Ukloni</button></div>
                    <input aria-label={`Pitanje ${index + 1}`} value={item.question} onChange={(event) => updateDraft('faq', draft.faq.map((entry, i) => i === index ? { ...entry, question: event.target.value } : entry))} className="w-full border-b border-slate-100 pb-2 text-sm font-bold outline-none focus:border-indigo-300" />
                    <textarea aria-label={`Odgovor ${index + 1}`} rows={2} value={item.answer} onChange={(event) => updateDraft('faq', draft.faq.map((entry, i) => i === index ? { ...entry, answer: event.target.value } : entry))} className="mt-2 w-full resize-y text-xs leading-5 text-slate-500 outline-none focus:text-slate-800" />
                  </div>)}
                  <button type="button" onClick={() => updateDraft('faq', [...draft.faq, { question: 'Novo pitanje', answer: 'Vaš odgovor ovde.' }])} className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700">+ Dodaj pitanje</button>
                </div>
              </EditorCard>
            </aside>

            <section className="min-w-0 overflow-hidden rounded-[1.75rem] border border-slate-200 bg-slate-200/70 p-2 shadow-sm md:p-4">
              <div className="mb-2 flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 md:px-3">
                <span className="flex items-center gap-2"><span className="flex gap-1"><i className="h-2 w-2 rounded-full bg-red-400"/><i className="h-2 w-2 rounded-full bg-amber-400"/><i className="h-2 w-2 rounded-full bg-emerald-400"/></span> Pregled sajta</span>
                <span className="hidden sm:inline">{siteUrl(draft.slug).replace(/^https?:\/\//, '')}</span>
                <span className="rounded-full bg-white px-2.5 py-1 text-slate-500">Desktop / mobilni</span>
              </div>
              <SitePreview key={bookingCount} draft={draft} onBooking={handleBooking} bookingMessage={bookingMessage} bookings={bookings} />
            </section>
          </div>
        </div>
      )}

      {screen === 'pricing' && (
        <PricingScreen
          onBack={() => setScreen('home')}
          onRequireAuth={() => requireAuth('Prijavite se da izaberete plan i pokrenete pretplatu.', 'pricing')}
          siteId={cloudSiteId}
        />
      )}

      {screen === 'auth' && (
        <AuthScreen
          onBack={() => setScreen(authReturn)}
          onDone={() => { setAuthReason(''); setScreen(authReturn); }}
          reason={authReason}
        />
      )}

      {screen === 'account' && (
        <AccountScreen
          onBack={() => setScreen('home')}
          onRequireAuth={() => requireAuth('Prijavite se da pristupite nalogu.', 'account')}
          onOpenPricing={() => setScreen('pricing')}
          onCreateSite={() => setScreen('home')}
          onEditSite={openCloudSite}
          onSignOut={() => void handleSignOut()}
        />
      )}

      {screen === 'analytics' && (
        <div className="mx-auto max-w-5xl px-5 pb-20 pt-12 md:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-xs font-extrabold uppercase tracking-[0.17em] text-indigo-700">Kontrolna tabla</p><h1 className="mt-2 text-3xl font-black tracking-tight">Statistika poseta</h1><p className="mt-2 text-sm text-slate-500">Koliko ljudi otvori vaše sajtove i koliko njih ostavi upit.</p></div>
            <button onClick={openBookings} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold hover:bg-slate-50">Svi upiti</button>
          </div>
          <div className="mt-7">
            <AnalyticsPanel onRequireAuth={() => requireAuth('Prijavite se da vidite statistiku svojih sajtova.', 'analytics')} />
          </div>
        </div>
      )}

      {screen === 'bookings' && (
        <div className="mx-auto max-w-5xl px-5 pb-20 pt-12 md:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-xs font-extrabold uppercase tracking-[0.17em] text-indigo-700">Kontrolna tabla</p><h1 className="mt-2 text-3xl font-black tracking-tight">Upiti za termine</h1><p className="mt-2 text-sm text-slate-500">{user ? 'Zahtevi sa sajtova sačuvanih na vašem nalogu.' : 'Zahtevi poslati kroz formu sajta stižu ovde, iz Supabase baze.'}</p></div>
            <button onClick={() => setScreen('home')} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold hover:bg-slate-50">Napravi sajt</button>
          </div>
          <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Ukupno upita" value={bookings.length.toString()} />
            <Stat label="Novi" value={bookings.filter((booking) => booking.status === 'Novo').length.toString()} />
            <Stat label="Potvrđeni" value={bookings.filter((booking) => booking.status === 'Potvrđeno').length.toString()} />
            <Stat label="Biznisi" value={new Set(bookings.map((booking) => booking.businessName)).size.toString()} />
          </div>
          <div className="mt-4">
            <LeadsPanel
              leads={bookings.map<LeadItem>((booking) => ({
                id: booking.id,
                businessName: booking.businessName,
                clientName: booking.clientName,
                phone: booking.phone,
                service: booking.service,
                date: booking.date,
                time: booking.time,
                status: booking.status,
                note: booking.note,
              }))}
              editable={Boolean(user) && configured}
              onUpdate={(id, patch) => {
                setBookings((current) => current.map((booking) => (booking.id === id ? { ...booking, ...patch } : booking)));
              }}
            />
          </div>
          <p className="mt-4 text-xs text-slate-400">{user ? 'Prikazuju se samo upiti za sajtove sa vašeg naloga.' : configured ? 'Prijavite se da biste menjali status i beleške.' : 'Demo režim: upiti se čuvaju u ovom pregledaču.'}</p>
        </div>
      )}

      {screen === 'orders' && (
        <div className="mx-auto max-w-5xl px-5 pb-20 pt-12 md:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.17em] text-indigo-700">Kontrolna tabla</p>
              <h1 className="mt-2 text-3xl font-black tracking-tight">Porudžbine iz prodavnica</h1>
              <p className="mt-2 text-sm text-slate-500">Narudžbine kupaca sa vaših objavljenih sajtova. Status menjate ovde — kupac ne vidi ovaj panel.</p>
            </div>
            <button onClick={() => setScreen('home')} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold hover:bg-slate-50">Napravi sajt</button>
          </div>
          <div className="mt-7">
            <OrdersPanel editable={Boolean(user) && configured} />
          </div>
        </div>
      )}
      {customOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4 py-8">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-black tracking-tight">Napravite svoj sajt</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Za bilo koju delatnost. Unesite osnovne podatke — sve ostalo menjate u uređivaču.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomOpen(false)}
                aria-label="Zatvori"
                className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                const next = buildCustomDraft(customName, customType, customBooking);
                setCustomOpen(false);
                setCustomName('');
                setCustomType('');
                openDraft(next);
              }}
              className="mt-5 space-y-3"
            >
              <label className="block text-xs font-bold text-slate-600">
                Naziv biznisa
                <input
                  value={customName}
                  onChange={(event) => setCustomName(event.target.value)}
                  required
                  placeholder="npr. Studio Mirko"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium outline-none transition focus:border-indigo-400 focus:bg-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-600">
                Čime se bavite?
                <input
                  value={customType}
                  onChange={(event) => setCustomType(event.target.value)}
                  placeholder="npr. popravka bicikala"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium outline-none transition focus:border-indigo-400 focus:bg-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-600">
                Kako primate klijente?
                <select
                  value={customBooking}
                  onChange={(event) => setCustomBooking(event.target.value as BookingType)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium outline-none transition focus:border-indigo-400 focus:bg-white"
                >
                  {bookingTypes.map((type) => (
                    <option key={type.id} value={type.id}>{type.label}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className="w-full rounded-xl bg-slate-950 px-4 py-3 text-sm font-extrabold text-white transition hover:bg-indigo-700">
                Napravi sajt
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

function presetName(templateId: string): string {
  const seed = presetSeeds.find((item) => item.id === templateId);
  return seed?.name ?? 'Šablon';
}

function TemplateCard({ eyebrow, title, description, color, icon, preview, bookingType, layout = 'classic', onChoose }: { eyebrow: string; title: string; description: string; color: string; icon: SiteIconName; preview: string; bookingType: string; layout?: LayoutId; onChoose: () => void }) {
  const layoutLabel = LAYOUTS.find((item) => item.id === layout)?.label ?? 'Klasičan';
  return <article className="group flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white transition hover:-translate-y-1 hover:border-slate-300 hover:shadow-xl">
    <div className="relative h-40 overflow-hidden p-5" style={{ background: layout === 'bold' ? color : `linear-gradient(135deg, ${color}18, #ffffff 80%)` }}>
      {layout === 'bold' ? (
        <div className="relative flex h-full flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black uppercase tracking-[0.18em] text-white/80">{preview}</span>
            <span className="h-4 w-4 bg-slate-950" />
          </div>
          <div className="space-y-1.5">
            <span className="block h-3 w-4/5 bg-white/90" />
            <span className="block h-3 w-3/5 bg-white/60" />
          </div>
          <div className="grid grid-cols-3 gap-2 border-t border-white/25 pt-2">
            <span className="h-1.5 bg-white/50" /><span className="h-1.5 bg-white/30" /><span className="h-1.5 bg-white/30" />
          </div>
        </div>
      ) : layout === 'editorial' ? (
        <div className="relative mx-auto flex h-full max-w-[270px] flex-col border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
            <span className="font-serif text-[9px] tracking-tight text-slate-800">{preview}</span>
            <span className="text-[6px] uppercase tracking-[0.22em] text-slate-400">{eyebrow}</span>
          </div>
          <div className="mt-3 space-y-1.5">
            <span className="block h-2 w-20" style={{ backgroundColor: color }} />
            <span className="block h-3 w-full bg-slate-300" />
            <span className="block h-3 w-2/3 bg-slate-300" />
          </div>
          <div className="mt-auto space-y-1.5 border-t border-slate-200 pt-2">
            <span className="block h-1.5 w-full bg-slate-100" />
            <span className="block h-1.5 w-full bg-slate-100" />
            <span className="block h-1.5 w-3/4 bg-slate-100" />
          </div>
        </div>
      ) : layout === 'premium' ? (
        <div className="relative flex h-full flex-col items-center justify-center bg-[#12110f] px-4">
          <span className="text-[6px] font-bold uppercase tracking-[0.3em]" style={{ color }}>{eyebrow}</span>
          <span className="mt-2 block h-2.5 w-2/3 bg-[#f0e9db]" />
          <span className="mt-1.5 block h-2.5 w-1/2 bg-white/40" />
          <span className="mt-2.5 block h-px w-10" style={{ backgroundColor: color }} />
          <div className="mt-3 flex w-full items-center gap-2 border-t border-white/10 pt-2">
            <span className="h-1 flex-1 bg-white/20" />
            <span className="h-1 w-6" style={{ backgroundColor: color }} />
          </div>
        </div>
      ) : layout === 'portfolio' ? (
        <div className="relative flex h-full flex-col">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-900">{preview}</span>
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: color }} />
          </div>
          <div className="mt-2 columns-3 gap-1">
            <span className="mb-1 block h-7 break-inside-avoid" style={{ backgroundColor: `${color}44` }} />
            <span className="mb-1 block h-9 break-inside-avoid bg-slate-200" />
            <span className="mb-1 block h-6 break-inside-avoid bg-slate-200" />
            <span className="mb-1 block h-6 break-inside-avoid bg-slate-200" />
            <span className="mb-1 block h-8 break-inside-avoid" style={{ backgroundColor: `${color}44` }} />
            <span className="mb-1 block h-5 break-inside-avoid bg-slate-200" />
          </div>
        </div>
      ) : layout === 'utility' ? (
        <div className="relative flex h-full flex-col justify-between rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
            <span className="text-[8px] font-black tracking-tight text-slate-900">{preview}</span>
            <span className="rounded px-1.5 py-0.5 text-[6px] font-black uppercase tracking-[0.1em] text-white" style={{ backgroundColor: color }}>Pozovi</span>
          </div>
          <div className="mt-2 space-y-1.5">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-2 border-b border-slate-100 pb-1.5">
                <span className="h-2 flex-1 bg-slate-300" />
                <span className="h-2 w-7 rounded-sm" style={{ backgroundColor: `${color}aa` }} />
              </div>
            ))}
          </div>
        </div>
      ) : layout === 'booking' ? (
        <div className="relative flex h-full items-stretch gap-2">
          <div className="flex flex-1 flex-col justify-center">
            <span className="text-[6px] font-black uppercase tracking-[0.2em]" style={{ color }}>{eyebrow}</span>
            <span className="mt-2 block h-2.5 w-full bg-slate-300" />
            <span className="mt-1.5 block h-2.5 w-3/4 bg-slate-300" />
            <span className="mt-3 block h-4 w-16 rounded" style={{ backgroundColor: color }} />
          </div>
          <div className="w-[46%] rounded-lg border border-slate-200 bg-white p-1.5 shadow-sm">
            <span className="block h-1 w-2/3 bg-slate-300" />
            <div className="mt-1.5 grid grid-cols-4 gap-0.5">
              {Array.from({ length: 12 }).map((_, cell) => (
                <span key={cell} className="aspect-square rounded-sm" style={cell === 5 || cell === 10 ? { backgroundColor: color } : { backgroundColor: '#e2e8f0' }} />
              ))}
            </div>
            <span className="mt-1.5 block h-1 w-full bg-slate-100" />
          </div>
        </div>
      ) : (<>
      <div className="absolute -right-6 -top-12 h-48 w-48 rounded-full opacity-20 blur-3xl" style={{ backgroundColor: color }} />
      <div className="relative mx-auto max-w-[260px] rounded-2xl border border-white bg-white/90 p-4 shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2"><span className="text-[10px] font-black">{preview}</span><span className="text-[8px] text-slate-400">Početna　 Usluge　 Kontakt</span></div>
        <div className="py-4 text-center"><SiteIcon name={icon} className="inline h-6 w-6" style={{ color }} /><div className="mx-auto mt-3 h-1 w-12 rounded-full" style={{ backgroundColor: color }} /></div>
        <div className="grid grid-cols-3 gap-2"><span className="h-8 rounded-lg bg-slate-100"/><span className="h-8 rounded-lg bg-slate-100"/><span className="h-8 rounded-lg bg-slate-100"/></div>
      </div>
      </>)}
      <span className="absolute bottom-3 right-4 rounded-full bg-white px-3 py-1 text-[10px] font-bold text-slate-500 shadow-sm">{layoutLabel} dizajn</span>
    </div>
    <div className="flex flex-1 flex-col p-5">
      <p className="text-[10px] font-extrabold uppercase tracking-[0.17em]" style={{ color }}>{eyebrow}</p>
      <div className="mt-1 flex items-start justify-between gap-3"><h3 className="text-lg font-black tracking-tight">{title}</h3><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${color}15`, color }}><SiteIcon name={icon} className="h-4 w-4" /></span></div>
      <p className="mt-2 text-xs leading-5 text-slate-500">{description}</p>
      <div className="mt-4 flex flex-wrap gap-2"><Pill>{bookingType}</Pill><Pill>Kalendar dostupnosti</Pill></div>
      <button onClick={onChoose} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold text-white transition hover:brightness-110" style={{ backgroundColor: color }}>Uredi ovaj šablon <span aria-hidden="true">→</span></button>
    </div>
  </article>;
}


function EditorCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="mb-4"><h2 className="text-sm font-black">{title}</h2><p className="mt-1 text-[10px] leading-4 text-slate-500">{subtitle}</p></div><div className="space-y-3">{children}</div></section>;
}

function Field({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return <label className="block min-w-0 text-xs font-bold text-slate-600">{label}<input type={type} value={value} onChange={(event) => onChange(event.target.value)} className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white" /></label>;
}



function Feature({ icon, title, text }: { icon: string; title: string; text: string }) {
  return <div className="flex gap-3 rounded-2xl p-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-xs font-black text-indigo-700">{icon}</span><span><span className="block text-sm font-extrabold">{title}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{text}</span></span></div>;
}

function Pill({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[9px] font-bold text-slate-600">{children}</span>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl bg-slate-50 p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-1 text-xl font-black">{value}</p></div>;
}