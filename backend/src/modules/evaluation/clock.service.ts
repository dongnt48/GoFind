import { BadRequestException, Injectable } from '@nestjs/common';
import { z } from 'zod';

const clockInput = z.strictObject({ now: z.iso.datetime({ offset: true }).nullable() });

@Injectable()
export class ClockService {
  private readonly overrides = new Map<string, string>();

  now(browserId: string) {
    return new Date(this.overrides.get(browserId) ?? Date.now());
  }

  current(browserId: string) {
    return {
      now: this.now(browserId).toISOString(),
      timezone: 'Asia/Ho_Chi_Minh',
      fixed: this.overrides.has(browserId),
    };
  }

  select(browserId: string, body: unknown) {
    const parsed = clockInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Thời điểm không hợp lệ.');
    if (parsed.data.now === null) this.overrides.delete(browserId);
    else {
      const date = new Date(parsed.data.now);
      if (!Number.isFinite(date.getTime())) throw new BadRequestException('Thời điểm không hợp lệ.');
      this.overrides.set(browserId, date.toISOString());
    }
    return this.current(browserId);
  }

  resetAll() {
    this.overrides.clear();
  }
}
