import { Prisma } from '@prisma/client';
import { maskPhone, redact } from '../../privacy';
import type { ViewerIdentity } from '../evaluation/identity.service';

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
  viewingSlots: { where: { isOpen: true }, select: { startsAt: true }, orderBy: { startsAt: 'asc' as const } },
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

export function listingDetailRecord(row: ListingDetailRow, viewer: ViewerIdentity) {
  const isOwnListing = viewer.role === 'owner' && viewer.owner_id === row.ownerId;
  return {
    ...listingRecord(row),
    viewer: {
      ...viewer,
      is_own_listing: isOwnListing,
    },
    address_hint: redact(row.addressHint ?? '', { allowPhone: isOwnListing }),
    lat: row.lat,
    lng: row.lng,
    description: redact(row.description, { allowPhone: isOwnListing }),
    contact: {
      owner_id: row.ownerId,
      name: redact(row.contactName),
      phone: isOwnListing ? row.contactPhone : maskPhone(row.contactPhone),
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
    aliases: row.aliases.map((alias) => redact(alias)),
    lat: row.lat,
    lng: row.lng,
  };
}
