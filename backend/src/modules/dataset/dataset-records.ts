import { Prisma } from '@prisma/client';
import { redact } from '../../privacy';

// Fields required for the list view only. Contact data is excluded at query time.
export const listingListSelect = {
  id: true,
  title: true,
  area: true,
  priceVnd: true,
  bedrooms: true,
  sizeM2: true,
  petPolicy: true,
  status: true,
  priceUpdatedAt: true,
} satisfies Prisma.ListingSelect;

export const listingDetailSelect = {
  ...listingListSelect,
  addressHint: true,
  lat: true,
  lng: true,
  description: true,
  ownerId: true,
  contactName: true,
  contactPhone: true,
  postedAt: true,
  viewingSlots: { select: { startsAt: true }, orderBy: { startsAt: 'asc' as const } },
} satisfies Prisma.ListingSelect;

type ListingListRow = Prisma.ListingGetPayload<{ select: typeof listingListSelect }>;
type ListingDetailRow = Prisma.ListingGetPayload<{ select: typeof listingDetailSelect }>;

export function listingRecord(row: ListingListRow) {
  return {
    id: row.id,
    title: redact(row.title),
    area: redact(row.area),
    price_vnd: Number(row.priceVnd),
    price_updated_at: row.priceUpdatedAt.toISOString().slice(0, 10),
    bedrooms: row.bedrooms,
    size_m2: Number(row.sizeM2),
    pet_policy: row.petPolicy,
    status: redact(row.status),
  };
}

function maskContact(phone: string) {
  const digits = phone
    .normalize('NFKC')
    .replace(/\D/g, '')
    .replace(/^84(?=\d{9,10}$)/, '0');
  return digits.length > 6 ? digits.slice(0, 3) + '****' + digits.slice(-3) : '****';
}

export function listingDetailRecord(row: ListingDetailRow) {
  return {
    ...listingRecord(row),
    address_hint: redact(row.addressHint ?? ''),
    lat: row.lat,
    lng: row.lng,
    description: redact(row.description),
    contact: {
      owner_id: row.ownerId,
      name: redact(row.contactName),
      phone: maskContact(row.contactPhone),
    },
    viewing_slots: row.viewingSlots.map((slot) => slot.startsAt.toISOString()),
    posted_at: row.postedAt.toISOString(),
  };
}

export function placeRecord(row: {
  id: string;
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
}) {
  return {
    id: row.id,
    name: redact(row.name),
    aliases: row.aliases.map(redact),
    lat: row.lat,
    lng: row.lng,
  };
}
