import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { OWNER } from './owners';

export type ViewerIdentity =
  { role: 'guest' | 'renter'; owner_id: null } | { role: 'owner'; owner_id: string };

export type ChatActor = { id: string; role: ViewerIdentity['role']; browserId: string };

const selectionSchema = z.discriminatedUnion('role', [
  z.strictObject({ role: z.literal('guest') }),
  z.strictObject({ role: z.literal('renter') }),
  z.strictObject({ role: z.literal('owner'), owner_id: z.string().min(1) }),
]);

@Injectable()
export class IdentityService {
  private readonly selections = new Map<string, ViewerIdentity>();

  current(browserId: string): ViewerIdentity {
    return this.selections.get(browserId) ?? { role: 'renter', owner_id: null };
  }

  chatActor(browserId: string, expectedIdentity?: string): ChatActor {
    const viewer = this.current(browserId);
    const key = viewer.role === 'owner' ? 'owner:' + viewer.owner_id : viewer.role;
    if (expectedIdentity !== undefined && expectedIdentity !== encodeURIComponent(key)) {
      throw new ConflictException('Danh tính đang dùng đã thay đổi. Vui lòng tải lại hội thoại.');
    }
    const id = viewer.role === 'owner' ? viewer.owner_id : viewer.role === 'guest' ? 'guest:' + browserId : browserId;
    return { id, role: viewer.role, browserId };
  }

  select(browserId: string, body: unknown, validOwners?: ReadonlySet<string>): ViewerIdentity {
    const parsed = selectionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Vai trò hoặc danh tính không hợp lệ.');

    let identity: ViewerIdentity;
    if (parsed.data.role === 'owner') {
      const allowed = validOwners ? validOwners.has(parsed.data.owner_id) : parsed.data.owner_id === OWNER.id;
      if (!allowed) {
        throw new BadRequestException('Chủ nhà không hợp lệ.');
      }
      identity = { role: 'owner', owner_id: parsed.data.owner_id };
    } else {
      identity = { role: parsed.data.role, owner_id: null };
    }
    this.selections.set(browserId, identity);
    return identity;
  }

  currentValidated(browserId: string, validOwners: ReadonlySet<string>): ViewerIdentity {
    const cur = this.current(browserId);
    if (cur.role === 'owner' && !validOwners.has(cur.owner_id)) {
      this.selections.delete(browserId);
      return { role: 'renter', owner_id: null };
    }
    return cur;
  }

  pruneOwners(validOwners: ReadonlySet<string>) {
    for (const [browserId, cur] of this.selections) {
      if (cur.role === 'owner' && !validOwners.has(cur.owner_id)) {
        this.selections.delete(browserId);
      }
    }
  }

  resetAll() {
    this.selections.clear();
  }
}
