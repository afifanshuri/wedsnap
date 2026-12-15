import crypto from 'node:crypto';
import { Pool } from 'pg';
import type { Redis } from 'ioredis';
import type {
  CreateEventInput,
  EventThemeConfig,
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

export class InvalidCursorError extends Error {
  constructor(message = 'Invalid pagination cursor') {
    super(message);
    this.name = 'InvalidCursorError';
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export type AddPhotoInput = Omit<WeddingPhoto, 'likes' | 'createdAt'> & {
  posterKey?: string;
};

export interface DataStore {
  createEvent(input: CreateEventInput): Promise<WeddingEvent>;
  getEventBySlug(slug: string): Promise<WeddingEvent | null>;
  updateEventTheme(eventId: string, themeConfig: EventThemeConfig): Promise<WeddingEvent | null>;
  listEvents(limit?: number): Promise<WeddingEvent[]>;
  addPhoto(photo: AddPhotoInput): Promise<WeddingPhoto>;
  listPhotos(
    eventId: string,
    limit: number,
    cursor?: string,
    kind?: MediaKind
  ): Promise<PaginatedPhotosResponse>;
  likePhoto(eventId: string, photoId: string): Promise<WeddingPhoto | null>;
  ping(): Promise<boolean>;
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
    const parts = raw.split('|');
    if (parts.length !== 2) return null;
    const [createdAt, id] = parts;
    if (!createdAt || !id || Number.isNaN(Date.parse(createdAt)) || !isUuid(id)) {
      return null;
    }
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
      photoCount: 0,
      createdAt: new Date().toISOString(),
      themeConfig: {},
    };
    this.eventsBySlug.set(demoEvent.slug, demoEvent);
    this.eventsById.set(demoEvent.id, demoEvent);

    const now = Date.now();
    const minutesAgo = (mins: number) => new Date(now - 60_000 * mins).toISOString();

    const demoPhotos: WeddingPhoto[] = [
      // 6 Polaroids
      {
        id: '22222222-2222-4222-8222-222222222201',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/polaroid-ceremony-arch.jpg',
        url: 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80',
        guestName: 'Elena R.',
        caption: 'Golden hour before the ceremony begins!',
        width: 1200,
        height: 800,
        likes: 24,
        createdAt: minutesAgo(18),
      },
      {
        id: '22222222-2222-4222-8222-222222222202',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/polaroid-champagne-toast.jpg',
        url: 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80',
        guestName: 'Marcus T.',
        caption: 'First toast under the fairy lights',
        width: 1200,
        height: 800,
        likes: 18,
        createdAt: minutesAgo(15),
      },
      {
        id: '22222222-2222-4222-8222-222222222203',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/polaroid-floral-table.jpg',
        url: 'https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?auto=format&fit=crop&w=1200&q=80',
        guestName: 'Priya K.',
        caption: 'The reception hall looks magical tonight',
        width: 1200,
        height: 800,
        likes: 31,
        createdAt: minutesAgo(12),
      },
      {
        id: '22222222-2222-4222-8222-222222222204',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/polaroid-garden-laugh.jpg',
        url: 'https://images.unsplash.com/photo-1522673607200-164d1b6ce486?auto=format&fit=crop&w=1200&q=80',
        guestName: 'Hannah W.',
        caption: 'Caught them stealing a quiet laugh in the garden',
        width: 1200,
        height: 800,
        likes: 42,
        createdAt: minutesAgo(9),
      },
      {
        id: '22222222-2222-4222-8222-222222222205',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/polaroid-aisle-walk.jpg',
        url: 'https://images.unsplash.com/photo-1520854221256-17451cc331bf?auto=format&fit=crop&w=1200&q=80',
        guestName: 'David C.',
        caption: 'Walking down the aisle — not a dry eye here',
        width: 1200,
        height: 800,
        likes: 29,
        createdAt: minutesAgo(6),
      },
      {
        id: '22222222-2222-4222-8222-222222222206',
        eventId: demoId,
        mediaKind: 'polaroid',
        objectKey: 'demo/polaroid-candlelight-dinner.jpg',
        url: 'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1200&q=80',
        guestName: 'Sofia M.',
        caption: 'Candlelight, roses, and the sweetest table setting',
        width: 1200,
        height: 800,
        likes: 15,
        createdAt: minutesAgo(3),
      },

      // 6 Photobooth Strips
      {
        id: '22222222-2222-4222-8222-222222222207',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-four-poses.jpg',
        url: 'https://images.unsplash.com/photo-1583939003579-730e3918a45a?auto=format&fit=crop&w=800&q=80',
        guestName: 'Chloe & Ben',
        caption: 'Four poses, zero chill — congrats Maya & Liam!',
        width: 720,
        height: 1920,
        likes: 27,
        createdAt: minutesAgo(17),
      },
      {
        id: '22222222-2222-4222-8222-222222222208',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-bridesmaids.jpg',
        url: 'https://images.unsplash.com/photo-1537633552985-df8429e8048b?auto=format&fit=crop&w=800&q=80',
        guestName: 'Nadia P.',
        caption: 'Bridesmaids crew taking over the booth!',
        width: 720,
        height: 1920,
        likes: 35,
        createdAt: minutesAgo(14),
      },
      {
        id: '22222222-2222-4222-8222-222222222209',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-best-dressed.jpg',
        url: 'https://images.unsplash.com/photo-1529634806980-85c3dd6d34ac?auto=format&fit=crop&w=800&q=80',
        guestName: 'Omar & Tariq',
        caption: 'Best dressed table in the conservatory',
        width: 720,
        height: 1920,
        likes: 19,
        createdAt: minutesAgo(11),
      },
      {
        id: '22222222-2222-4222-8222-222222222210',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-champagne-tower.jpg',
        url: 'https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?auto=format&fit=crop&w=800&q=80',
        guestName: 'Grace L.',
        caption: 'Champagne tower energy all night long',
        width: 720,
        height: 1920,
        likes: 22,
        createdAt: minutesAgo(8),
      },
      {
        id: '22222222-2222-4222-8222-222222222211',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-dance-break.jpg',
        url: 'https://images.unsplash.com/photo-1525772764200-be829a350797?auto=format&fit=crop&w=800&q=80',
        guestName: 'Lucas & Mei',
        caption: 'Snuck away from the dance floor for a strip',
        width: 720,
        height: 1920,
        likes: 14,
        createdAt: minutesAgo(5),
      },
      {
        id: '22222222-2222-4222-8222-222222222212',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-sparklers.jpg',
        url: 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=800&q=80',
        guestName: 'Avery J.',
        caption: 'Sparklers, confetti, and endless smiles',
        width: 720,
        height: 1920,
        likes: 38,
        createdAt: minutesAgo(2),
      },

      // 6 VHS Video Wishes
      {
        id: '22222222-2222-4222-8222-222222222213',
        eventId: demoId,
        mediaKind: 'video',
        objectKey: 'demo/vhs-aunt-clara.mp4',
        url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        posterUrl: 'https://images.unsplash.com/photo-1532712938310-34cb3982ef74?auto=format&fit=crop&w=800&q=80',
        durationMs: 14000,
        guestName: 'Aunt Clara',
        caption: 'Forever & Always — Love from Boston',
        width: 1280,
        height: 720,
        likes: 33,
        createdAt: minutesAgo(16),
      },
      {
        id: '22222222-2222-4222-8222-222222222214',
        eventId: demoId,
        mediaKind: 'video',
        objectKey: 'demo/vhs-college-toast.mp4',
        url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4',
        posterUrl: 'https://images.unsplash.com/photo-1460978812857-470ed1c77af0?auto=format&fit=crop&w=800&q=80',
        durationMs: 11500,
        guestName: 'Sam & Jordan',
        caption: 'College Roommates Toast',
        width: 1280,
        height: 720,
        likes: 26,
        createdAt: minutesAgo(13),
      },
      {
        id: '22222222-2222-4222-8222-222222222215',
        eventId: demoId,
        mediaKind: 'video',
        objectKey: 'demo/vhs-uncle-mateo.mp4',
        url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        posterUrl: 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=800&q=80',
        durationMs: 9000,
        guestName: 'Uncle Mateo',
        caption: 'Cheers to a Lifetime of Adventures',
        width: 1280,
        height: 720,
        likes: 19,
        createdAt: minutesAgo(10),
      },
      {
        id: '22222222-2222-4222-8222-222222222216',
        eventId: demoId,
        mediaKind: 'video',
        objectKey: 'demo/vhs-maid-of-honor.mp4',
        url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4',
        posterUrl: 'https://images.unsplash.com/photo-1469371670807-013ccf25f16a?auto=format&fit=crop&w=800&q=80',
        durationMs: 15000,
        guestName: 'Tessa R.',
        caption: 'Maid of Honor Midnight Wish',
        width: 1280,
        height: 720,
        likes: 44,
        createdAt: minutesAgo(7),
      },
      {
        id: '22222222-2222-4222-8222-222222222217',
        eventId: demoId,
        mediaKind: 'video',
        objectKey: 'demo/vhs-dance-floor.mp4',
        url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        posterUrl: 'https://images.unsplash.com/photo-1513278974582-3e1b4a4fa21e?auto=format&fit=crop&w=800&q=80',
        durationMs: 7500,
        guestName: 'Noah & Kenji',
        caption: 'See You on the Dance Floor!',
        width: 1280,
        height: 720,
        likes: 21,
        createdAt: minutesAgo(4),
      },
      {
        id: '22222222-2222-4222-8222-222222222218',
        eventId: demoId,
        mediaKind: 'video',
        objectKey: 'demo/vhs-grandma-rose.mp4',
        url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4',
        posterUrl: 'https://images.unsplash.com/photo-1505932794465-147d1f1b2c97?auto=format&fit=crop&w=800&q=80',
        durationMs: 12500,
        guestName: 'Grandma Rose',
        caption: 'My Blessing for Maya & Liam',
        width: 1280,
        height: 720,
        likes: 52,
        createdAt: minutesAgo(1),
      },
    ];

    demoPhotos.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    demoEvent.photoCount = demoPhotos.length;
    this.photosByEvent.set(demoId, demoPhotos);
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
      themeConfig: {},
    };

    this.eventsBySlug.set(slug, event);
    this.eventsById.set(event.id, event);
    this.photosByEvent.set(event.id, []);
    return event;
  }

  async getEventBySlug(slug: string): Promise<WeddingEvent | null> {
    return this.eventsBySlug.get(slug.toLowerCase()) ?? null;
  }

  async updateEventTheme(
    eventId: string,
    themeConfig: EventThemeConfig
  ): Promise<WeddingEvent | null> {
    const event = this.eventsById.get(eventId);
    if (!event) return null;
    event.themeConfig = themeConfig;
    return event;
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
      if (!parsed) {
        throw new InvalidCursorError();
      }
      const idx = list.findIndex(
        (p) => p.createdAt < parsed.createdAt || (p.createdAt === parsed.createdAt && p.id < parsed.id)
      );
      startIndex = idx === -1 ? list.length : idx;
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

  async ping(): Promise<boolean> {
    return true;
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
      ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
      max: config.databasePoolMax,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    this.pool.on('error', (err) => {
      console.error('Unexpected Postgres pool error:', err);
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
      themeConfig:
        row.theme_config && typeof row.theme_config === 'object' && !Array.isArray(row.theme_config)
          ? (row.theme_config as EventThemeConfig)
          : {},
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

  async updateEventTheme(
    eventId: string,
    themeConfig: EventThemeConfig
  ): Promise<WeddingEvent | null> {
    if (!isUuid(eventId)) return null;

    const result = await this.pool.query(
      'UPDATE events SET theme_config = $1::jsonb WHERE id = $2 RETURNING *',
      [JSON.stringify(themeConfig), eventId]
    );
    if (result.rows.length === 0) return null;

    const event = this.mapEvent(result.rows[0]);
    if (this.redis) {
      await this.redis.del(`event:slug:${event.slug}`);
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
    if (!isUuid(eventId)) {
      return { items: [], nextCursor: null, totalCount: 0 };
    }

    const parsed = cursor ? decodeCursor(cursor) : null;
    if (cursor && !parsed) {
      throw new InvalidCursorError();
    }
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
    if (!isUuid(eventId) || !isUuid(photoId)) {
      return null;
    }

    const result = await this.pool.query(
      `UPDATE photos SET likes = likes + 1
       WHERE id = $1 AND event_id = $2
       RETURNING *`,
      [photoId, eventId]
    );
    if (result.rows.length === 0) return null;
    return this.mapPhoto(result.rows[0]);
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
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
