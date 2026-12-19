import { ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { parseDataset } from './dataset.schema';
import type { ViewerIdentity } from '../evaluation/identity.service';
import { OWNER } from '../evaluation/owners';
import { matchesPet, rankListings, searchSelect, type SearchCriteria } from '../search/search';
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

  async owners(): Promise<{ id: string; name: string }[]> {
    return this.db.$transaction(
      async (tx) => {
        const fromListings = await tx.listing.findMany({
          distinct: ['ownerId'],
          orderBy: [{ ownerId: 'asc' }, { id: 'asc' }],
          select: { ownerId: true, contactName: true },
        });
        if (fromListings.length > 0) {
          return fromListings.map(({ ownerId, contactName }) => ({ id: ownerId, name: contactName }));
        }
        const fallback = await tx.user.findMany({
          where: { role: 'owner' },
          orderBy: { id: 'asc' },
          select: { id: true, displayName: true },
        });
        return fallback.length > 0
          ? fallback.map(({ id, displayName }) => ({ id, name: displayName }))
          : [OWNER];
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async ownerIds(): Promise<Set<string>> {
    const list = await this.owners();
    return new Set(list.map(({ id }) => id));
  }

  async searchOptions(db: Prisma.TransactionClient) {
    const [listings, places] = await Promise.all([
      db.listing.findMany({ where: { status: 'active' }, distinct: ['area'], select: { area: true }, orderBy: { area: 'asc' } }),
      db.place.findMany({ select: { name: true, aliases: true, lat: true, lng: true } }),
    ]);
    return { areas: listings.map(({ area }) => area), places };
  }

  async search(db: Prisma.TransactionClient, criteria: SearchCriteria, now: Date, newerThan?: Date) {
    const rows = await db.listing.findMany({
      where: {
        status: 'active',
        ...(criteria.areas.length && { area: { in: criteria.areas } }),
        ...(criteria.bedrooms !== null && { bedrooms: criteria.bedrooms }),
      },
      select: searchSelect,
    });
    return rankListings(rows, criteria, now, newerThan);
  }

  activeListings(db: Prisma.TransactionClient, ids: string[]) {
    return db.listing.findMany({
      where: { id: { in: ids }, status: 'active' },
      select: { ...listingListSelect, viewingSlots: searchSelect.viewingSlots },
    });
  }

  async searchChoices(db: Prisma.TransactionClient, criteria: SearchCriteria) {
    const rows = await db.listing.findMany({
      where: {
        status: 'active',
        ...(criteria.areas.length && { area: { in: criteria.areas } }),
        ...(criteria.bedrooms !== null && { bedrooms: criteria.bedrooms }),
      },
      distinct: ['bedrooms', 'priceVnd', 'petPolicy'],
      select: { bedrooms: true, priceVnd: true, petPolicy: true },
      orderBy: [{ priceVnd: 'asc' }, { bedrooms: 'asc' }],
    });
    const petMatches = rows.filter(({ petPolicy }) => matchesPet(petPolicy, criteria.pet));
    const eligible = petMatches.filter((row) => !criteria.budget || (criteria.budget.inclusive ? Number(row.priceVnd) <= criteria.budget.value : Number(row.priceVnd) < criteria.budget.value));
    return {
      budgets: [...new Set(petMatches.map(({ priceVnd }) => Number(priceVnd)))].slice(0, 4),
      bedrooms: [...new Set(eligible.map(({ bedrooms }) => bedrooms))].sort((a, b) => a - b).slice(0, 5),
    };
  }

  async listRecords(kind: 'listings' | 'places', page: number, viewer?: ViewerIdentity, filterByViewer = !!viewer) {
    const pageSize = 20;
    const offset = (page - 1) * pageSize;
    const activeViewer: ViewerIdentity = viewer ?? { role: 'renter', owner_id: null };
    return this.db.$transaction(
      async (tx) => {
        if (kind === 'listings') {
          const where = filterByViewer
            ? activeViewer.role === 'owner'
              ? { ownerId: activeViewer.owner_id }
              : { status: 'active' }
            : {};
          const [rows, total] = await Promise.all([
            tx.listing.findMany({
              where,
              orderBy: { id: 'asc' },
              skip: offset,
              take: pageSize,
              select: listingDetailSelect,
            }),
            tx.listing.count({ where }),
          ]);
          return { items: rows.map((row) => listingDetailRecord(row, activeViewer)), total, page, pageSize };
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

  async resetState() {
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT business.reset_all()::text`;
    }, { timeout: 15000 });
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
            await tx.catalogueRevision.update({ where: { singleton: true }, data: { version: { increment: 1 } } });
          }

          const insertedPlaces = await tx.place.createMany({ data: places, skipDuplicates: true });
          const existing = await tx.listing.findMany({
            where: { id: { in: listings.map((listing) => listing.id) } },
            select: { id: true },
          });
          const existingIds = new Set(existing.map(({ id }) => id));
          const newListings = listings.filter((listing) => !existingIds.has(listing.id));

          const ownerMap = new Map<string, string>();
          for (const listing of newListings) {
            if (!ownerMap.has(listing.contact.owner_id)) {
              ownerMap.set(listing.contact.owner_id, listing.contact.name);
            }
          }
          if (ownerMap.size > 0) {
            const ownerIds = [...ownerMap.keys()];
            await tx.user.createMany({
              data: Array.from(ownerMap, ([id, displayName]) => ({ id, displayName, role: 'owner' })),
              skipDuplicates: true,
            });
            const existingOwners = await tx.user.findMany({
              where: { id: { in: ownerIds } },
              select: { id: true, role: true, displayName: true },
            });
            if (existingOwners.some((u) => u.role !== 'owner')) {
              throw new Error('Conflicting owner role');
            }
            for (const u of existingOwners) {
              const nextName = ownerMap.get(u.id);
              if (nextName && u.displayName !== nextName) {
                await tx.user.update({ where: { id: u.id }, data: { displayName: nextName } });
              }
            }
          }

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
              ownerId: listing.contact.owner_id,
              contactName: listing.contact.name,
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
