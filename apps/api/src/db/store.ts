import crypto from 'node:crypto';
import { Pool } from 'pg';
import type { Redis } from 'ioredis';
import type {
  CreateEventInput,
  MediaKind,
  PaginatedPhotosResponse,
  WeddingEvent,
  WeddingPhoto,
} from '@wedsnap/shared';
import { config } from '../config.js';

export class DuplicatePhotoError extends Error {
  constructor(message = 'Photo has already been confirmed') {
    super(message);
    this.name = 'DuplicatePhotoError';
  }
}

export type AddPhotoInput = Omit<WeddingPhoto, 'likes' | 'createdAt'> & {
  posterKey?: string;
};

export interface DataStore {
  createEvent(input: CreateEventInput): Promise<WeddingEvent>;
  getEventBySlug(slug: string): Promise<WeddingEvent | null>;
  listEvents(limit?: number): Promise<WeddingEvent[]>;
  addPhoto(photo: AddPhotoInput): Promise<WeddingPhoto>;
  listPhotos(
    eventId: string,
    limit: number,
    cursor?: string,
    kind?: MediaKind
  ): Promise<PaginatedPhotosResponse>;
  likePhoto(eventId: string, photoId: string): Promise<WeddingPhoto | null>;
  close(): Promise<void>;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(`${createdAt}|${id}`, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const [createdAt, id] = raw.split('|');
    if (!createdAt || !id) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

class MemoryStore implements DataStore {
  private eventsBySlug = new Map<string, WeddingEvent>();
  private eventsById = new Map<string, WeddingEvent>();
  private photosByEvent = new Map<string, WeddingPhoto[]>();

  constructor() {
    // Seed a demo wedding so users can explore WedSnap immediately
    const demoId = '11111111-1111-4111-8111-111111111111';
    const demoEvent: WeddingEvent = {
      id: demoId,
      slug: 'maya-and-liam',
      title: 'Maya & Liam Wedding Celebration',
      coupleNames: 'Maya & Liam',
      eventDate: '2026-12-19',
      location: 'Botanical Conservatory, San Francisco',
      welcomeMessage:
        'Welcome to our wedding! Snap candid moments all night and drop them here so we can relive every smile together.',
      photoCount: 3,
      createdAt: new Date().toISOString(),
    };
    this.eventsBySlug.set(demoEvent.slug, demoEvent);
    this.eventsById.set(demoEvent.id, demoEvent);

    const now = Date.now();
    this.photosByEvent.set(demoId, [
      {
        id: '22222222-2222-4222-8222-222222222201',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/ceremony-arch.jpg',
        url: 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80',
        guestName: 'Elena R.',
        caption: 'Golden hour before the ceremony begins!',
        width: 1200,
        height: 800,
        likes: 24,
        createdAt: new Date(now - 60_000 * 3).toISOString(),
      },
      {
        id: '22222222-2222-4222-8222-222222222202',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/champagne-toast.jpg',
        url: 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80',
        guestName: 'Marcus T.',
        caption: 'First toast under the fairy lights',
        width: 1200,
        height: 800,
        likes: 18,
        createdAt: new Date(now - 60_000 * 2).toISOString(),
      },
      {
        id: '22222222-2222-4222-8222-222222222203',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/floral-table.jpg',
        url: 'https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?auto=format&fit=crop&w=1200&q=80',
        guestName: 'Priya K.',
        caption: 'The reception hall looks magical tonight',
        width: 1200,
        height: 800,
        likes: 31,
        createdAt: new Date(now - 60_000).toISOString(),
      },
    ]);
  }

  async createEvent(input: CreateEventInput): Promise<WeddingEvent> {
    const baseSlug = input.slug || slugify(input.coupleNames) || 'wedding';
    let slug = baseSlug;
    let attempt = 1;
    while (this.eventsBySlug.has(slug)) {
      slug = `${baseSlug}-${attempt++}`;
    }

    const event: WeddingEvent = {
      id: crypto.randomUUID(),
      slug,
      title: input.title,
      coupleNames: input.coupleNames,
      eventDate: input.eventDate,
      location: input.location ?? '',
      welcomeMessage: input.welcomeMessage ?? '',
      photoCount: 0,
      createdAt: new Date().toISOString(),
    };

    this.eventsBySlug.set(slug, event);
    this.eventsById.set(event.id, event);
    this.photosByEvent.set(event.id, []);
    return event;
  }

  async getEventBySlug(slug: string): Promise<WeddingEvent | null> {
    return this.eventsBySlug.get(slug.toLowerCase()) ?? null;
  }

  async listEvents(limit = 12): Promise<WeddingEvent[]> {
    return Array.from(this.eventsById.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async addPhoto(photo: AddPhotoInput): Promise<WeddingPhoto> {
    const event = this.eventsById.get(photo.eventId);
    if (!event) {
      throw new Error('Event not found');
    }

    const list = this.photosByEvent.get(photo.eventId) ?? [];
    if (list.some((existing) => existing.id === photo.id || existing.objectKey === photo.objectKey)) {
      throw new DuplicatePhotoError();
    }

    const { posterKey: _posterKey, ...publicFields } = photo;
    const record: WeddingPhoto = {
      ...publicFields,
      likes: 0,
      createdAt: new Date().toISOString(),
    };

    list.unshift(record);
    this.photosByEvent.set(photo.eventId, list);
    event.photoCount = list.length;
    return record;
  }

  async listPhotos(
    eventId: string,
    limit: number,
    cursor?: string,
    kind?: MediaKind
  ): Promise<PaginatedPhotosResponse> {
    const all = this.photosByEvent.get(eventId) ?? [];
    const list = kind ? all.filter((p) => p.mediaKind === kind) : all;
    let startIndex = 0;

    if (cursor) {
      const parsed = decodeCursor(cursor);
      if (parsed) {
        const idx = list.findIndex(
          (p) => p.createdAt < parsed.createdAt || (p.createdAt === parsed.createdAt && p.id < parsed.id)
        );
        startIndex = idx === -1 ? list.length : idx;
      }
    }

    const items = list.slice(startIndex, startIndex + limit);
    const hasMore = startIndex + limit < list.length;
    const last = items.at(-1);

    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
      totalCount: list.length,
    };
  }

  async likePhoto(eventId: string, photoId: string): Promise<WeddingPhoto | null> {
    const list = this.photosByEvent.get(eventId);
    if (!list) return null;
    const photo = list.find((p) => p.id === photoId);
    if (!photo) return null;
    photo.likes += 1;
    return photo;
  }

  async close(): Promise<void> {
    // Nothing to close for in-memory store
  }
}

class PostgresStore implements DataStore {
  private pool: Pool;
  private redis: Redis | null;

  constructor(redis: Redis | null) {
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      max: config.databasePoolMax,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    this.redis = redis;
  }

  private mapEvent(row: Record<string, unknown>): WeddingEvent {
    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      coupleNames: String(row.couple_names),
      eventDate:
        row.event_date instanceof Date
          ? row.event_date.toISOString().slice(0, 10)
          : String(row.event_date).slice(0, 10),
      location: String(row.location ?? ''),
      welcomeMessage: String(row.welcome_message ?? ''),
      photoCount: Number(row.photo_count ?? 0),
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    };
  }

  private mapPhoto(row: Record<string, unknown>): WeddingPhoto {
    return {
      id: String(row.id),
      eventId: String(row.event_id),
      mediaKind: (row.media_kind ? String(row.media_kind) : 'polaroid') as MediaKind,
      objectKey: String(row.object_key),
      url: String(row.url),
      posterUrl: row.poster_url != null ? String(row.poster_url) : undefined,
      durationMs: row.duration_ms != null ? Number(row.duration_ms) : undefined,
      guestName: String(row.guest_name),
      caption: String(row.caption ?? ''),
      width: row.width != null ? Number(row.width) : undefined,
      height: row.height != null ? Number(row.height) : undefined,
      likes: Number(row.likes ?? 0),
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    };
  }

  async createEvent(input: CreateEventInput): Promise<WeddingEvent> {
    const slug =
      input.slug || `${slugify(input.coupleNames) || 'wedding'}-${crypto.randomBytes(2).toString('hex')}`;

    const result = await this.pool.query(
      `INSERT INTO events (slug, title, couple_names, event_date, location, welcome_message)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [slug, input.title, input.coupleNames, input.eventDate, input.location ?? '', input.welcomeMessage ?? '']
    );

    const event = this.mapEvent(result.rows[0]);
    if (this.redis) {
      await this.redis.set(`event:slug:${event.slug}`, JSON.stringify(event), 'EX', 60);
    }
    return event;
  }

  async getEventBySlug(slug: string): Promise<WeddingEvent | null> {
    const normalized = slug.toLowerCase();
    if (this.redis) {
      const cached = await this.redis.get(`event:slug:${normalized}`);
      if (cached) return JSON.parse(cached) as WeddingEvent;
    }

    const result = await this.pool.query('SELECT * FROM events WHERE slug = $1 LIMIT 1', [normalized]);
    if (result.rows.length === 0) return null;

    const event = this.mapEvent(result.rows[0]);
    if (this.redis) {
      await this.redis.set(`event:slug:${normalized}`, JSON.stringify(event), 'EX', 60);
    }
    return event;
  }

  async listEvents(limit = 12): Promise<WeddingEvent[]> {
    const result = await this.pool.query(
      'SELECT * FROM events ORDER BY created_at DESC LIMIT $1',
      [limit]
    );
    return result.rows.map((r) => this.mapEvent(r));
  }

  async addPhoto(photo: AddPhotoInput): Promise<WeddingPhoto> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const inserted = await client.query(
        `INSERT INTO photos (
           id, event_id, media_kind, object_key, url, poster_key, poster_url, duration_ms,
           guest_name, caption, width, height
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`,
        [
          photo.id,
          photo.eventId,
          photo.mediaKind,
          photo.objectKey,
          photo.url,
          photo.posterKey ?? null,
          photo.posterUrl ?? null,
          photo.durationMs ?? null,
          photo.guestName,
          photo.caption,
          photo.width ?? null,
          photo.height ?? null,
        ]
      );

      const updatedEvent = await client.query(
        'UPDATE events SET photo_count = photo_count + 1 WHERE id = $1 RETURNING slug',
        [photo.eventId]
      );
      await client.query('COMMIT');

      if (this.redis) {
        const keysToDelete = [`event:count:${photo.eventId}:${photo.mediaKind}`];
        if (updatedEvent.rows[0]?.slug) {
          keysToDelete.push(`event:slug:${String(updatedEvent.rows[0].slug)}`);
        }
        await this.redis.del(...keysToDelete);
      }

      return this.mapPhoto(inserted.rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23505') {
        throw new DuplicatePhotoError();
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async listPhotos(
    eventId: string,
    limit: number,
    cursor?: string,
    kind?: MediaKind
  ): Promise<PaginatedPhotosResponse> {
    const parsed = cursor ? decodeCursor(cursor) : null;
    const fetchLimit = limit + 1;

    const conditions = ['event_id = $1'];
    const params: unknown[] = [eventId];

    if (kind) {
      params.push(kind);
      conditions.push(`media_kind = $${params.length}`);
    }

    if (parsed) {
      params.push(parsed.createdAt, parsed.id);
      conditions.push(`(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`);
    }

    params.push(fetchLimit);
    const { rows } = await this.pool.query(
      `SELECT * FROM photos
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC, id DESC
       LIMIT $${params.length}`,
      params
    );

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const items = sliced.map((r) => this.mapPhoto(r));
    const last = items.at(-1);

    let totalCount: number;
    if (kind) {
      const cacheKey = `event:count:${eventId}:${kind}`;
      const cached = this.redis ? await this.redis.get(cacheKey) : null;
      if (cached !== null) {
        totalCount = Number(cached);
      } else {
        const countResult = await this.pool.query(
          'SELECT COUNT(*)::int AS count FROM photos WHERE event_id = $1 AND media_kind = $2',
          [eventId, kind]
        );
        totalCount = Number(countResult.rows[0]?.count ?? items.length);
        if (this.redis) {
          await this.redis.set(cacheKey, String(totalCount), 'EX', 10);
        }
      }
    } else {
      const countResult = await this.pool.query('SELECT photo_count FROM events WHERE id = $1', [eventId]);
      totalCount = Number(countResult.rows[0]?.photo_count ?? items.length);
    }

    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
      totalCount,
    };
  }

  async likePhoto(eventId: string, photoId: string): Promise<WeddingPhoto | null> {
    const result = await this.pool.query(
      `UPDATE photos SET likes = likes + 1
       WHERE id = $1 AND event_id = $2
       RETURNING *`,
      [photoId, eventId]
    );
    if (result.rows.length === 0) return null;
    return this.mapPhoto(result.rows[0]);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export function createStore(redis: Redis | null): DataStore {
  if (config.dbDriver === 'postgres') {
    return new PostgresStore(redis);
  }
  return new MemoryStore();
}
