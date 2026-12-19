import { ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { parseDataset } from './dataset.schema';
import type { ViewerIdentity } from '../evaluation/identity.service';
import { OWNER } from '../evaluation/owners';
import { rankListings, searchCriteria, searchSelect } from '../search/search';
import {
  listingDetailRecord,
  listingDetailSelect,
  listingListSelect,
  listingRecord,
  placeRecord,
} from './dataset-records';

@Injectable()
export class DatasetService {
  private readonly db = new PrismaClient();

  async onModuleDestroy() {
    await this.db.$disconnect();
  }

  private async counts(db: Prisma.TransactionClient) {
    const [places, listings, viewingSlots] = await Promise.all([
      db.place.count(),
      db.listing.count(),
      db.viewingSlot.count(),
    ]);
    return { places, listings, viewingSlots };
  }

  async summary() {
    return this.db.$transaction((tx) => this.counts(tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  async search(messages: string[], now: Date) {
    return this.db.$transaction(async (tx) => {
      const [areas, places] = await Promise.all([
        tx.listing.findMany({ distinct: ['area'], select: { area: true } }),
        tx.place.findMany({ select: { name: true, aliases: true, lat: true, lng: true } }),
      ]);
      const criteria = searchCriteria(messages, areas.map(({ area }) => area), places, now);
      if (!criteria) return undefined;
      const rows = await tx.listing.findMany({
        where: {
          status: 'active',
          ...(criteria.areas.length && { area: { in: criteria.areas } }),
          ...(criteria.bedrooms !== null && { bedrooms: criteria.bedrooms }),
        },
        select: searchSelect,
      });
      return rankListings(rows, criteria, now);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async listRecords(kind: 'listings' | 'places', page: number, viewer?: ViewerIdentity) {
    const pageSize = 20;
    const offset = (page - 1) * pageSize;
    return this.db.$transaction(
      async (tx) => {
        if (kind === 'listings') {
          const where = viewer?.role === 'owner' ? { ownerId: viewer.owner_id } : viewer ? { status: 'active' } : {};
          const [rows, total] = await Promise.all([
            tx.listing.findMany({
              where,
              orderBy: { id: 'asc' },
              skip: offset,
              take: pageSize,
              select: listingListSelect,
            }),
            tx.listing.count({ where }),
          ]);
          return { items: rows.map(listingRecord), total, page, pageSize };
        }
        const [rows, total] = await Promise.all([
          tx.place.findMany({ orderBy: { id: 'asc' }, skip: offset, take: pageSize }),
          tx.place.count(),
        ]);
        return { items: rows.map(placeRecord), total, page, pageSize };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async detail(
    kind: 'listings' | 'places',
    id: string,
    viewer: ViewerIdentity = { role: 'renter', owner_id: null },
    publicCatalogue = false,
  ) {
    if (kind === 'listings') {
      const row = await this.db.listing.findUnique({ where: { id }, select: listingDetailSelect });
      if (!row || (publicCatalogue && row.status !== 'active' &&
        !(viewer.role === 'owner' && viewer.owner_id === row.ownerId))) {
        throw new NotFoundException('Không tìm thấy tin đăng.');
      }
      return listingDetailRecord(row, viewer);
    }
    const row = await this.db.place.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Không tìm thấy địa điểm.');
    return placeRecord(row);
  }

  async createOwnedListing(body: unknown, viewer: ViewerIdentity) {
    if (viewer.role !== 'owner') throw new ForbiddenException('Chỉ chủ nhà được tạo tin đăng.');
    const parsed = parseDataset({ places: [], listings: [body] });
    if (!parsed.valid) return parsed;
    const listing = parsed.dataset.listings[0];
    if (listing.contact.owner_id !== viewer.owner_id) {
      throw new ForbiddenException('Bạn chỉ được tạo tin cho chính mình.');
    }
    return this.createRecord('listings', listing);
  }

  async createRecord(kind: 'listings' | 'places', body: unknown) {
    const dataset =
      kind === 'listings' ? { places: [], listings: [body] } : { places: [body], listings: [] };
    const result = await this.append(dataset);
    if (!result.valid) return result;
    if (result.inserted[kind] !== 1) {
      return {
        valid: false as const,
        errorCount: 1,
        errors: [{ path: kind + '[0].id', message: 'ID đã tồn tại.' }],
      };
    }
    return result;
  }

  append(body: unknown) {
    return this.importDataset(body, false);
  }

  replace(body: unknown) {
    return this.importDataset(body, true);
  }

  private async importDataset(body: unknown, replace: boolean) {
    const parsed = parseDataset(body);
    if (!parsed.valid) return parsed;
    const { places, listings } = parsed.dataset;

    try {
      return await this.db.$transaction(
        async (tx) => {
          // Serialize both import modes so another writer cannot interleave with replacement.
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(77180203)::text`;

          // Validate before this point, and clear only inside the transaction that loads the new records.
          const removed = replace ? await this.counts(tx) : undefined;
          if (replace) {
            await tx.$queryRaw`SELECT business.clear_dataset()::text`;
          }

          const insertedPlaces = await tx.place.createMany({ data: places, skipDuplicates: true });
          const existing = await tx.listing.findMany({
            where: { id: { in: listings.map((listing) => listing.id) } },
            select: { id: true },
          });
          const existingIds = new Set(existing.map(({ id }) => id));
          const newListings = listings.filter((listing) => !existingIds.has(listing.id));

          const insertedListings = await tx.listing.createManyAndReturn({
            data: newListings.map((listing) => ({
              id: listing.id,
              title: listing.title,
              area: listing.area,
              addressHint: listing.address_hint,
              lat: listing.lat,
              lng: listing.lng,
              priceVnd: BigInt(listing.price_vnd),
              priceUpdatedAt: new Date(listing.price_updated_at),
              bedrooms: listing.bedrooms,
              sizeM2: listing.size_m2,
              petPolicy: listing.pet_policy,
              description: listing.description,
              ownerId: OWNER.id,
              contactName: OWNER.name,
              contactPhone: listing.contact.phone,
              postedAt: new Date(listing.posted_at),
              status: listing.status,
            })),
            select: { id: true },
            skipDuplicates: true,
          });
          const insertedIds = new Set(insertedListings.map(({ id }) => id));
          const insertedSlots = await tx.viewingSlot.createMany({
            data: newListings
              .filter((listing) => insertedIds.has(listing.id))
              .flatMap((listing) =>
                listing.viewing_slots.map((slot) => ({
                  listingId: listing.id,
                  startsAt: new Date(slot),
                })),
              ),
            skipDuplicates: true,
          });

          return {
            valid: true as const,
            ...(removed && { removed }),
            inserted: {
              places: insertedPlaces.count,
              listings: insertedListings.length,
              viewingSlots: insertedSlots.count,
            },
            skipped: {
              places: places.length - insertedPlaces.count,
              listings: listings.length - insertedListings.length,
            },
            totals: await this.counts(tx),
          };
        },
        { timeout: 15000 },
      );
    } catch {
      // Database errors may contain raw contact values. Never expose those to the caller.
      throw new ServiceUnavailableException('Không thể nhập dữ liệu. Vui lòng thử lại.');
    }
  }
}
