import crypto from 'node:crypto';
import { Pool } from 'pg';
import type { Redis } from 'ioredis';
import type {
  AdminEventSummary,
  AdminOverviewMetrics,
  AdminUpdateEventInput,
  AdminUserSummary,
  CreateEventInput,
  EventThemeConfig,
  HostEventSummary,
  HostUser,
  MediaKind,
  PaginatedPhotosResponse,
  PaymentStatus,
  UpdateEventInput,
  UserRole,
  WeddingEvent,
  WeddingPhoto,
} from '@wedsnap/shared';
import { config } from '../config.js';

export const DEMO_HOST_USER_ID = '00000000-0000-4000-8000-000000000001';

export function toPublicEvent(event: WeddingEvent): WeddingEvent {
  const { hostUserId: _hostUserId, chipPurchaseId: _chipPurchaseId, ...publicEvent } = event;
  return publicEvent;
}

export interface CreateEventOptions {
  hostUserId?: string | null;
  paymentStatus?: PaymentStatus;
}

export interface DeletePhotoResult {
  photo: WeddingPhoto;
  posterKey?: string | null;
}

export interface DeleteEventResult {
  event: WeddingEvent;
  deletedMediaCount: number;
  objectKeys: string[];
}

export interface AdminListEventsParams {
  search?: string;
  paymentStatus?: PaymentStatus;
  limit?: number;
  offset?: number;
}

export type RoleResolver = (userId: string, email: string) => UserRole;

function defaultRoleResolver(_userId: string, email: string): UserRole {
  const normalized = email.trim().toLowerCase();
  return normalized && config.adminEmails.has(normalized) ? 'admin' : 'couple';
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function collectThemeObjectKeys(themeConfig?: EventThemeConfig): string[] {
  const keys: string[] = [];
  const coverKey = themeConfig?.album?.coverImageKey;
  if (typeof coverKey === 'string' && coverKey.trim()) {
    keys.push(coverKey.trim());
  }
  const overlayKey = themeConfig?.photobooth?.overlayImageKey;
  if (typeof overlayKey === 'string' && overlayKey.trim()) {
    keys.push(overlayKey.trim());
  }
  return keys;
}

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
  createEvent(input: CreateEventInput, options?: CreateEventOptions): Promise<WeddingEvent>;
  getEventBySlug(slug: string): Promise<WeddingEvent | null>;
  getEventById(eventId: string): Promise<WeddingEvent | null>;
  findEventByHostUserId(hostUserId: string): Promise<WeddingEvent | null>;
  listHostEvents(hostUserId: string): Promise<HostEventSummary[]>;
  updateEvent(eventId: string, input: UpdateEventInput): Promise<WeddingEvent | null>;
  updateEventTheme(eventId: string, themeConfig: EventThemeConfig): Promise<WeddingEvent | null>;
  markEventPaid(eventId: string, chipPurchaseId: string, paidAt?: string): Promise<WeddingEvent | null>;
  listEvents(limit?: number): Promise<WeddingEvent[]>;
  addPhoto(photo: AddPhotoInput): Promise<WeddingPhoto>;
  deletePhoto(eventId: string, photoId: string): Promise<DeletePhotoResult | null>;
  listPhotos(
    eventId: string,
    limit: number,
    cursor?: string,
    kind?: MediaKind
  ): Promise<PaginatedPhotosResponse>;
  likePhoto(eventId: string, photoId: string): Promise<WeddingPhoto | null>;
  upsertHostProfile(user: Pick<HostUser, 'id' | 'email' | 'name'>): Promise<void>;
  getPlatformOverview(unitPriceSen: number): Promise<AdminOverviewMetrics>;
  listAllEventsAdmin(params?: AdminListEventsParams): Promise<{ items: AdminEventSummary[]; total: number }>;
  adminUpdateEvent(slug: string, input: AdminUpdateEventInput): Promise<WeddingEvent | null>;
  deleteEvent(eventId: string): Promise<DeleteEventResult | null>;
  listAllUsersAdmin(resolveRole?: RoleResolver): Promise<AdminUserSummary[]>;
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

interface StoredHostProfile {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  lastSeenAt: string;
}

class MemoryStore implements DataStore {
  private eventsBySlug = new Map<string, WeddingEvent>();
  private eventsById = new Map<string, WeddingEvent>();
  private photosByEvent = new Map<string, WeddingPhoto[]>();
  private posterKeyByPhotoId = new Map<string, string>();
  private eventIdByChipPurchaseId = new Map<string, string>();
  private hostProfiles = new Map<string, StoredHostProfile>();

  constructor() {
    // Seed a demo wedding so users can explore WedSnap immediately (dev memory mode only)
    const demoId = '11111111-1111-4111-8111-111111111111';
    const createdAt = new Date().toISOString();
    this.hostProfiles.set(DEMO_HOST_USER_ID, {
      id: DEMO_HOST_USER_ID,
      email: 'demo@wedsnap.app',
      name: 'Maya & Liam',
      createdAt,
      lastSeenAt: createdAt,
    });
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
      createdAt,
      themeConfig: {},
      hostUserId: DEMO_HOST_USER_ID,
      paymentStatus: 'paid',
      uploadsLocked: false,
      chipPurchaseId: null,
      paidAt: createdAt,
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
        url: '/samples/strips/photobooth-four-poses.jpg',
        guestName: 'Chloe & Ben',
        caption: 'Four poses, zero chill — congrats Maya & Liam!',
        width: 480,
        height: 1320,
        likes: 27,
        createdAt: minutesAgo(17),
      },
      {
        id: '22222222-2222-4222-8222-222222222208',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-bridesmaids.jpg',
        url: '/samples/strips/photobooth-bridesmaids.jpg',
        guestName: 'Nadia P.',
        caption: 'Bridesmaids crew taking over the booth!',
        width: 480,
        height: 1320,
        likes: 35,
        createdAt: minutesAgo(14),
      },
      {
        id: '22222222-2222-4222-8222-222222222209',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-best-dressed.jpg',
        url: '/samples/strips/photobooth-best-dressed.jpg',
        guestName: 'Omar & Tariq',
        caption: 'Best dressed table in the conservatory',
        width: 480,
        height: 1320,
        likes: 19,
        createdAt: minutesAgo(11),
      },
      {
        id: '22222222-2222-4222-8222-222222222210',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-champagne-tower.jpg',
        url: '/samples/strips/photobooth-champagne-tower.jpg',
        guestName: 'Grace L.',
        caption: 'Champagne tower energy all night long',
        width: 480,
        height: 1320,
        likes: 22,
        createdAt: minutesAgo(8),
      },
      {
        id: '22222222-2222-4222-8222-222222222211',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-dance-break.jpg',
        url: '/samples/strips/photobooth-dance-break.jpg',
        guestName: 'Lucas & Mei',
        caption: 'Snuck away from the dance floor for a strip',
        width: 480,
        height: 1320,
        likes: 14,
        createdAt: minutesAgo(5),
      },
      {
        id: '22222222-2222-4222-8222-222222222212',
        eventId: demoId,
        mediaKind: 'photobooth',
        objectKey: 'demo/photobooth-sparklers.jpg',
        url: '/samples/strips/photobooth-sparklers.jpg',
        guestName: 'Avery J.',
        caption: 'Sparklers, confetti, and endless smiles',
        width: 480,
        height: 1320,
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

      // 6 Vinyl Voice Wishes
      {
        id: '22222222-2222-4222-8222-222222222219',
        eventId: demoId,
        mediaKind: 'audio',
        objectKey: 'demo/voice-1.wav',
        url: '/samples/audio/voice-1.wav',
        durationMs: 8500,
        guestName: 'Elena & Marcus',
        caption: 'First Dance Toast from Table 4',
        likes: 27,
        createdAt: minutesAgo(15),
      },
      {
        id: '22222222-2222-4222-8222-222222222220',
        eventId: demoId,
        mediaKind: 'audio',
        objectKey: 'demo/voice-2.wav',
        url: '/samples/audio/voice-2.wav',
        durationMs: 11200,
        guestName: 'Uncle David',
        caption: 'Advice for a Happy Home',
        likes: 31,
        createdAt: minutesAgo(12),
      },
      {
        id: '22222222-2222-4222-8222-222222222221',
        eventId: demoId,
        mediaKind: 'audio',
        objectKey: 'demo/voice-3.wav',
        url: '/samples/audio/voice-3.wav',
        durationMs: 6800,
        guestName: 'Priya N.',
        caption: 'So Happy for You Two!',
        likes: 22,
        createdAt: minutesAgo(9),
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        eventId: demoId,
        mediaKind: 'audio',
        objectKey: 'demo/voice-4.wav',
        url: '/samples/audio/voice-4.wav',
        durationMs: 13400,
        guestName: 'Leo & Hannah',
        caption: 'Midnight Garden Serenade',
        likes: 36,
        createdAt: minutesAgo(6),
      },
      {
        id: '22222222-2222-4222-8222-222222222223',
        eventId: demoId,
        mediaKind: 'audio',
        objectKey: 'demo/voice-5.wav',
        url: '/samples/audio/voice-5.wav',
        durationMs: 9600,
        guestName: 'Cousin Sofia',
        caption: 'Childhood Memories & Cheers',
        likes: 29,
        createdAt: minutesAgo(3),
      },
      {
        id: '22222222-2222-4222-8222-222222222224',
        eventId: demoId,
        mediaKind: 'audio',
        objectKey: 'demo/voice-6.wav',
        url: '/samples/audio/voice-6.wav',
        durationMs: 12000,
        guestName: 'Mom & Dad',
        caption: 'Our Endless Love & Blessing',
        likes: 48,
        createdAt: minutesAgo(1),
      },
    ];

    demoPhotos.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    demoEvent.photoCount = demoPhotos.length;
    this.photosByEvent.set(demoId, demoPhotos);
  }

  async createEvent(input: CreateEventInput, options: CreateEventOptions = {}): Promise<WeddingEvent> {
    const baseSlug = input.slug || slugify(input.coupleNames) || 'wedding';
    let slug = baseSlug;
    let attempt = 1;
    while (this.eventsBySlug.has(slug)) {
      slug = `${baseSlug}-${attempt++}`;
    }

    const now = new Date().toISOString();
    const paymentStatus: PaymentStatus = options.paymentStatus ?? 'paid';
    const event: WeddingEvent = {
      id: crypto.randomUUID(),
      slug,
      title: input.title,
      coupleNames: input.coupleNames,
      eventDate: input.eventDate,
      location: input.location ?? '',
      welcomeMessage: input.welcomeMessage ?? '',
      photoCount: 0,
      createdAt: now,
      themeConfig: {},
      hostUserId: options.hostUserId ?? null,
      paymentStatus,
      uploadsLocked: false,
      chipPurchaseId: null,
      paidAt: paymentStatus === 'paid' ? now : null,
    };

    this.eventsBySlug.set(slug, event);
    this.eventsById.set(event.id, event);
    this.photosByEvent.set(event.id, []);
    return event;
  }

  async getEventBySlug(slug: string): Promise<WeddingEvent | null> {
    return this.eventsBySlug.get(slug.toLowerCase()) ?? null;
  }

  async getEventById(eventId: string): Promise<WeddingEvent | null> {
    return this.eventsById.get(eventId) ?? null;
  }

  async findEventByHostUserId(hostUserId: string): Promise<WeddingEvent | null> {
    for (const event of this.eventsById.values()) {
      if (event.hostUserId === hostUserId) {
        return event;
      }
    }
    return null;
  }

  private buildHostEventSummary(event: WeddingEvent): HostEventSummary {
    const photos = this.photosByEvent.get(event.id) ?? [];
    let polaroidCount = 0;
    let photoboothCount = 0;
    let videoCount = 0;
    let audioCount = 0;
    let totalLikes = 0;

    for (const p of photos) {
      if (p.mediaKind === 'polaroid') polaroidCount += 1;
      else if (p.mediaKind === 'photobooth') photoboothCount += 1;
      else if (p.mediaKind === 'video') videoCount += 1;
      else if (p.mediaKind === 'audio') audioCount += 1;
      totalLikes += p.likes;
    }

    return {
      ...event,
      polaroidCount,
      photoboothCount,
      videoCount,
      audioCount,
      countsByKind: {
        polaroid: polaroidCount,
        photobooth: photoboothCount,
        video: videoCount,
        audio: audioCount,
      },
      totalLikes,
    };
  }

  async listHostEvents(hostUserId: string): Promise<HostEventSummary[]> {
    return Array.from(this.eventsById.values())
      .filter((event) => event.hostUserId === hostUserId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((event) => this.buildHostEventSummary(event));
  }

  async updateEvent(eventId: string, input: UpdateEventInput): Promise<WeddingEvent | null> {
    const event = this.eventsById.get(eventId);
    if (!event) return null;

    if (input.title !== undefined) event.title = input.title;
    if (input.coupleNames !== undefined) event.coupleNames = input.coupleNames;
    if (input.eventDate !== undefined) event.eventDate = input.eventDate;
    if (input.location !== undefined) event.location = input.location;
    if (input.welcomeMessage !== undefined) event.welcomeMessage = input.welcomeMessage;
    if (input.uploadsLocked !== undefined) event.uploadsLocked = input.uploadsLocked;
    return event;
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

  async markEventPaid(
    eventId: string,
    chipPurchaseId: string,
    paidAt: string = new Date().toISOString()
  ): Promise<WeddingEvent | null> {
    const event = this.eventsById.get(eventId);
    if (!event) return null;

    const existingOwner = this.eventIdByChipPurchaseId.get(chipPurchaseId);
    if (existingOwner && existingOwner !== eventId) {
      return null;
    }

    if (event.paymentStatus === 'paid' && event.chipPurchaseId === chipPurchaseId) {
      return event;
    }

    if (event.paymentStatus !== 'paid') {
      event.paymentStatus = 'paid';
      event.chipPurchaseId = chipPurchaseId;
      event.paidAt = event.paidAt ?? paidAt;
      this.eventIdByChipPurchaseId.set(chipPurchaseId, eventId);
    }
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

    const { posterKey, ...publicFields } = photo;
    const record: WeddingPhoto = {
      ...publicFields,
      wishColor: photo.wishColor ?? null,
      likes: 0,
      createdAt: new Date().toISOString(),
    };

    list.unshift(record);
    this.photosByEvent.set(photo.eventId, list);
    if (posterKey) {
      this.posterKeyByPhotoId.set(record.id, posterKey);
    }
    event.photoCount = list.length;
    return record;
  }

  async deletePhoto(eventId: string, photoId: string): Promise<DeletePhotoResult | null> {
    const event = this.eventsById.get(eventId);
    const list = this.photosByEvent.get(eventId);
    if (!event || !list) return null;

    const index = list.findIndex((p) => p.id === photoId && p.eventId === eventId);
    if (index === -1) return null;

    const [removed] = list.splice(index, 1);
    event.photoCount = list.length;
    const posterKey = this.posterKeyByPhotoId.get(photoId) ?? null;
    this.posterKeyByPhotoId.delete(photoId);
    return { photo: removed, posterKey };
  }

  async listPhotos(
    eventId: string,
    limit: number,
    cursor?: string,
    kind?: MediaKind
  ): Promise<PaginatedPhotosResponse> {
    const all = this.photosByEvent.get(eventId) ?? [];
    const list = (kind ? all.filter((p) => p.mediaKind === kind) : [...all]).sort((a, b) => {
      if (a.createdAt !== b.createdAt) {
        return a.createdAt > b.createdAt ? -1 : 1;
      }
      if (a.id !== b.id) {
        return a.id > b.id ? -1 : 1;
      }
      return 0;
    });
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

  async upsertHostProfile(user: Pick<HostUser, 'id' | 'email' | 'name'>): Promise<void> {
    const now = new Date().toISOString();
    const existing = this.hostProfiles.get(user.id);
    this.hostProfiles.set(user.id, {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: existing?.createdAt ?? now,
      lastSeenAt: now,
    });
  }

  async getPlatformOverview(unitPriceSen: number): Promise<AdminOverviewMetrics> {
    const events = Array.from(this.eventsById.values());
    let paidEvents = 0;
    let draftEvents = 0;
    let chipPaidEvents = 0;

    for (const ev of events) {
      if (ev.paymentStatus === 'paid') {
        paidEvents += 1;
        if (ev.chipPurchaseId) chipPaidEvents += 1;
      } else {
        draftEvents += 1;
      }
    }

    let totalMedia = 0;
    let polaroidCount = 0;
    let photoboothCount = 0;
    let videoCount = 0;
    let audioCount = 0;
    let totalLikes = 0;

    for (const photos of this.photosByEvent.values()) {
      for (const p of photos) {
        totalMedia += 1;
        if (p.mediaKind === 'polaroid') polaroidCount += 1;
        else if (p.mediaKind === 'photobooth') photoboothCount += 1;
        else if (p.mediaKind === 'video') videoCount += 1;
        else if (p.mediaKind === 'audio') audioCount += 1;
        totalLikes += p.likes;
      }
    }

    const estimatedRevenueSen = paidEvents * unitPriceSen;
    return {
      totalCouples: this.hostProfiles.size,
      totalEvents: events.length,
      paidEvents,
      draftEvents,
      chipPaidEvents,
      totalMedia,
      polaroidCount,
      photoboothCount,
      videoCount,
      audioCount,
      totalLikes,
      unitPriceSen,
      estimatedRevenueSen,
      estimatedRevenueMyr: estimatedRevenueSen / 100,
    };
  }

  async listAllEventsAdmin(
    params: AdminListEventsParams = {}
  ): Promise<{ items: AdminEventSummary[]; total: number }> {
    const search = params.search?.trim().toLowerCase() ?? '';
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const all = Array.from(this.eventsById.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((event) => {
        const host = event.hostUserId ? this.hostProfiles.get(event.hostUserId) : undefined;
        return {
          ...this.buildHostEventSummary(event),
          hostEmail: host?.email ?? null,
          hostName: host?.name ?? null,
        };
      })
      .filter((item) => {
        if (params.paymentStatus && item.paymentStatus !== params.paymentStatus) {
          return false;
        }
        if (search) {
          const haystacks = [item.slug, item.title, item.coupleNames, item.hostEmail ?? ''];
          if (!haystacks.some((h) => h.toLowerCase().includes(search))) {
            return false;
          }
        }
        return true;
      });

    return {
      items: all.slice(offset, offset + limit),
      total: all.length,
    };
  }

  async adminUpdateEvent(slug: string, input: AdminUpdateEventInput): Promise<WeddingEvent | null> {
    const event = this.eventsBySlug.get(slug.toLowerCase());
    if (!event) return null;

    if (input.paymentStatus !== undefined) {
      event.paymentStatus = input.paymentStatus;
      if (input.paymentStatus === 'paid') {
        event.paidAt = event.paidAt ?? new Date().toISOString();
      } else {
        event.paidAt = null;
      }
    }
    if (input.uploadsLocked !== undefined) {
      event.uploadsLocked = input.uploadsLocked;
    }
    return event;
  }

  async deleteEvent(eventId: string): Promise<DeleteEventResult | null> {
    const event = this.eventsById.get(eventId);
    if (!event) return null;

    const photos = this.photosByEvent.get(eventId) ?? [];
    const keySet = new Set<string>(collectThemeObjectKeys(event.themeConfig));

    for (const p of photos) {
      if (p.objectKey) keySet.add(p.objectKey);
      const posterKey = this.posterKeyByPhotoId.get(p.id);
      if (posterKey) {
        keySet.add(posterKey);
        this.posterKeyByPhotoId.delete(p.id);
      }
    }

    if (event.chipPurchaseId) {
      this.eventIdByChipPurchaseId.delete(event.chipPurchaseId);
    }
    this.eventsById.delete(eventId);
    this.eventsBySlug.delete(event.slug);
    this.photosByEvent.delete(eventId);

    return {
      event,
      deletedMediaCount: photos.length,
      objectKeys: Array.from(keySet),
    };
  }

  async listAllUsersAdmin(resolveRole: RoleResolver = defaultRoleResolver): Promise<AdminUserSummary[]> {
    const statsByHostId = new Map<
      string,
      { eventCount: number; paidEventCount: number; totalMediaCount: number }
    >();

    for (const ev of this.eventsById.values()) {
      if (!ev.hostUserId) continue;
      const cur = statsByHostId.get(ev.hostUserId) ?? {
        eventCount: 0,
        paidEventCount: 0,
        totalMediaCount: 0,
      };
      cur.eventCount += 1;
      if (ev.paymentStatus === 'paid') cur.paidEventCount += 1;
      cur.totalMediaCount += ev.photoCount;
      statsByHostId.set(ev.hostUserId, cur);
    }

    return Array.from(this.hostProfiles.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((profile) => {
        const stats = statsByHostId.get(profile.id);
        return {
          id: profile.id,
          email: profile.email,
          name: profile.name,
          role: resolveRole(profile.id, profile.email),
          eventCount: stats?.eventCount ?? 0,
          paidEventCount: stats?.paidEventCount ?? 0,
          totalMediaCount: stats?.totalMediaCount ?? 0,
          createdAt: profile.createdAt,
          lastSeenAt: profile.lastSeenAt,
        };
      });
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
      hostUserId: row.host_user_id != null ? String(row.host_user_id) : null,
      paymentStatus: (row.payment_status === 'draft' ? 'draft' : 'paid') as PaymentStatus,
      uploadsLocked: Boolean(row.uploads_locked),
      chipPurchaseId: row.chip_purchase_id != null ? String(row.chip_purchase_id) : null,
      paidAt:
        row.paid_at instanceof Date
          ? row.paid_at.toISOString()
          : row.paid_at != null
            ? String(row.paid_at)
            : null,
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
      wishColor: row.wish_color != null ? String(row.wish_color) : null,
      width: row.width != null ? Number(row.width) : undefined,
      height: row.height != null ? Number(row.height) : undefined,
      likes: Number(row.likes ?? 0),
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    };
  }

  async createEvent(input: CreateEventInput, options: CreateEventOptions = {}): Promise<WeddingEvent> {
    const slug =
      input.slug || `${slugify(input.coupleNames) || 'wedding'}-${crypto.randomBytes(2).toString('hex')}`;
    const paymentStatus: PaymentStatus = options.paymentStatus ?? 'paid';
    const paidAt = paymentStatus === 'paid' ? new Date().toISOString() : null;

    const result = await this.pool.query(
      `INSERT INTO events (
         slug, title, couple_names, event_date, location, welcome_message,
         host_user_id, payment_status, paid_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        slug,
        input.title,
        input.coupleNames,
        input.eventDate,
        input.location ?? '',
        input.welcomeMessage ?? '',
        options.hostUserId ?? null,
        paymentStatus,
        paidAt,
      ]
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

  async getEventById(eventId: string): Promise<WeddingEvent | null> {
    if (!isUuid(eventId)) return null;
    const result = await this.pool.query('SELECT * FROM events WHERE id = $1 LIMIT 1', [eventId]);
    if (result.rows.length === 0) return null;
    return this.mapEvent(result.rows[0]);
  }

  async findEventByHostUserId(hostUserId: string): Promise<WeddingEvent | null> {
    const result = await this.pool.query(
      'SELECT * FROM events WHERE host_user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [hostUserId]
    );
    if (result.rows.length === 0) return null;
    return this.mapEvent(result.rows[0]);
  }

  async listHostEvents(hostUserId: string): Promise<HostEventSummary[]> {
    const result = await this.pool.query(
      `SELECT
         e.*,
         COUNT(p.id) FILTER (WHERE p.media_kind = 'polaroid')::int AS polaroid_count,
         COUNT(p.id) FILTER (WHERE p.media_kind = 'photobooth')::int AS photobooth_count,
         COUNT(p.id) FILTER (WHERE p.media_kind = 'video')::int AS video_count,
         COUNT(p.id) FILTER (WHERE p.media_kind = 'audio')::int AS audio_count,
         COALESCE(SUM(p.likes), 0)::int AS total_likes
       FROM events e
       LEFT JOIN photos p ON p.event_id = e.id
       WHERE e.host_user_id = $1
       GROUP BY e.id
       ORDER BY e.created_at DESC`,
      [hostUserId]
    );

    return result.rows.map((row) => {
      const polaroidCount = Number(row.polaroid_count ?? 0);
      const photoboothCount = Number(row.photobooth_count ?? 0);
      const videoCount = Number(row.video_count ?? 0);
      const audioCount = Number(row.audio_count ?? 0);
      return {
        ...this.mapEvent(row),
        polaroidCount,
        photoboothCount,
        videoCount,
        audioCount,
        countsByKind: {
          polaroid: polaroidCount,
          photobooth: photoboothCount,
          video: videoCount,
          audio: audioCount,
        },
        totalLikes: Number(row.total_likes ?? 0),
      };
    });
  }

  async updateEvent(eventId: string, input: UpdateEventInput): Promise<WeddingEvent | null> {
    if (!isUuid(eventId)) return null;

    const setClauses: string[] = [];
    const params: unknown[] = [];

    if (input.title !== undefined) {
      params.push(input.title);
      setClauses.push(`title = $${params.length}`);
    }
    if (input.coupleNames !== undefined) {
      params.push(input.coupleNames);
      setClauses.push(`couple_names = $${params.length}`);
    }
    if (input.eventDate !== undefined) {
      params.push(input.eventDate);
      setClauses.push(`event_date = $${params.length}`);
    }
    if (input.location !== undefined) {
      params.push(input.location);
      setClauses.push(`location = $${params.length}`);
    }
    if (input.welcomeMessage !== undefined) {
      params.push(input.welcomeMessage);
      setClauses.push(`welcome_message = $${params.length}`);
    }
    if (input.uploadsLocked !== undefined) {
      params.push(input.uploadsLocked);
      setClauses.push(`uploads_locked = $${params.length}`);
    }

    if (setClauses.length === 0) return this.getEventById(eventId);

    params.push(eventId);
    const result = await this.pool.query(
      `UPDATE events SET ${setClauses.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );
    if (result.rows.length === 0) return null;

    const event = this.mapEvent(result.rows[0]);
    if (this.redis) {
      await this.redis.del(`event:slug:${event.slug}`);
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

  async markEventPaid(
    eventId: string,
    chipPurchaseId: string,
    paidAt: string = new Date().toISOString()
  ): Promise<WeddingEvent | null> {
    if (!isUuid(eventId)) return null;

    const result = await this.pool.query(
      `UPDATE events
       SET payment_status = 'paid',
           chip_purchase_id = $2,
           paid_at = COALESCE(paid_at, $3::timestamptz)
       WHERE id = $1 AND (payment_status != 'paid' OR chip_purchase_id = $2)
       RETURNING *`,
      [eventId, chipPurchaseId, paidAt]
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
           guest_name, caption, wish_color, width, height
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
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
          photo.wishColor ?? null,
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

  async deletePhoto(eventId: string, photoId: string): Promise<DeletePhotoResult | null> {
    if (!isUuid(eventId) || !isUuid(photoId)) return null;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const deleted = await client.query(
        'DELETE FROM photos WHERE id = $1 AND event_id = $2 RETURNING *',
        [photoId, eventId]
      );
      if (deleted.rows.length === 0) {
        await client.query('ROLLBACK');
        return null;
      }

      const updatedEvent = await client.query(
        'UPDATE events SET photo_count = GREATEST(photo_count - 1, 0) WHERE id = $1 RETURNING slug',
        [eventId]
      );
      await client.query('COMMIT');

      const row = deleted.rows[0];
      const photo = this.mapPhoto(row);
      const posterKey = row.poster_key != null ? String(row.poster_key) : null;

      if (this.redis) {
        const keysToDelete = [`event:count:${eventId}:${photo.mediaKind}`];
        if (updatedEvent.rows[0]?.slug) {
          keysToDelete.push(`event:slug:${String(updatedEvent.rows[0].slug)}`);
        }
        await this.redis.del(...keysToDelete);
      }

      return { photo, posterKey };
    } catch (err) {
      await client.query('ROLLBACK');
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

  async upsertHostProfile(user: Pick<HostUser, 'id' | 'email' | 'name'>): Promise<void> {
    await this.pool.query(
      `INSERT INTO host_profiles (id, email, name, created_at, last_seen_at)
       VALUES ($1, $2, $3, NOW(), NOW())
       ON CONFLICT (id) DO UPDATE
         SET email = EXCLUDED.email,
             name = EXCLUDED.name,
             last_seen_at = NOW()`,
      [user.id, user.email, user.name]
    );
  }

  async getPlatformOverview(unitPriceSen: number): Promise<AdminOverviewMetrics> {
    const [eventsRes, mediaRes] = await Promise.all([
      this.pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM host_profiles) AS total_couples,
           COUNT(*)::int AS total_events,
           COUNT(*) FILTER (WHERE payment_status = 'paid')::int AS paid_events,
           COUNT(*) FILTER (WHERE payment_status = 'draft')::int AS draft_events,
           COUNT(*) FILTER (WHERE payment_status = 'paid' AND chip_purchase_id IS NOT NULL)::int AS chip_paid_events
         FROM events`
      ),
      this.pool.query(
        `SELECT
           COUNT(*)::int AS total_media,
           COUNT(*) FILTER (WHERE media_kind = 'polaroid')::int AS polaroid_count,
           COUNT(*) FILTER (WHERE media_kind = 'photobooth')::int AS photobooth_count,
           COUNT(*) FILTER (WHERE media_kind = 'video')::int AS video_count,
           COUNT(*) FILTER (WHERE media_kind = 'audio')::int AS audio_count,
           COALESCE(SUM(likes), 0)::int AS total_likes
         FROM photos`
      ),
    ]);

    const eRow = eventsRes.rows[0] ?? {};
    const mRow = mediaRes.rows[0] ?? {};
    const paidEvents = Number(eRow.paid_events ?? 0);
    const estimatedRevenueSen = paidEvents * unitPriceSen;

    return {
      totalCouples: Number(eRow.total_couples ?? 0),
      totalEvents: Number(eRow.total_events ?? 0),
      paidEvents,
      draftEvents: Number(eRow.draft_events ?? 0),
      chipPaidEvents: Number(eRow.chip_paid_events ?? 0),
      totalMedia: Number(mRow.total_media ?? 0),
      polaroidCount: Number(mRow.polaroid_count ?? 0),
      photoboothCount: Number(mRow.photobooth_count ?? 0),
      videoCount: Number(mRow.video_count ?? 0),
      audioCount: Number(mRow.audio_count ?? 0),
      totalLikes: Number(mRow.total_likes ?? 0),
      unitPriceSen,
      estimatedRevenueSen,
      estimatedRevenueMyr: estimatedRevenueSen / 100,
    };
  }

  async listAllEventsAdmin(
    params: AdminListEventsParams = {}
  ): Promise<{ items: AdminEventSummary[]; total: number }> {
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);
    const conditions: string[] = [];
    const filterParams: unknown[] = [];

    if (params.paymentStatus) {
      filterParams.push(params.paymentStatus);
      conditions.push(`e.payment_status = $${filterParams.length}`);
    }

    const search = params.search?.trim();
    if (search) {
      filterParams.push(`%${escapeLike(search)}%`);
      const idx = filterParams.length;
      conditions.push(
        `(e.slug ILIKE $${idx} ESCAPE '\\' OR e.title ILIKE $${idx} ESCAPE '\\' OR e.couple_names ILIKE $${idx} ESCAPE '\\' OR COALESCE(hp.email, '') ILIKE $${idx} ESCAPE '\\')`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const listParams = [...filterParams, limit, offset];

    const [countRes, listRes] = await Promise.all([
      this.pool.query(
        `SELECT COUNT(*)::int AS total
         FROM events e
         LEFT JOIN host_profiles hp ON hp.id = e.host_user_id
         ${whereClause}`,
        filterParams
      ),
      this.pool.query(
        `SELECT
           e.*,
           hp.email AS host_email,
           hp.name AS host_name,
           COUNT(p.id) FILTER (WHERE p.media_kind = 'polaroid')::int AS polaroid_count,
           COUNT(p.id) FILTER (WHERE p.media_kind = 'photobooth')::int AS photobooth_count,
           COUNT(p.id) FILTER (WHERE p.media_kind = 'video')::int AS video_count,
           COUNT(p.id) FILTER (WHERE p.media_kind = 'audio')::int AS audio_count,
           COALESCE(SUM(p.likes), 0)::int AS total_likes
         FROM events e
         LEFT JOIN host_profiles hp ON hp.id = e.host_user_id
         LEFT JOIN photos p ON p.event_id = e.id
         ${whereClause}
         GROUP BY e.id, hp.email, hp.name
         ORDER BY e.created_at DESC
         LIMIT $${filterParams.length + 1}
         OFFSET $${filterParams.length + 2}`,
        listParams
      ),
    ]);

    const items: AdminEventSummary[] = listRes.rows.map((row) => {
      const polaroidCount = Number(row.polaroid_count ?? 0);
      const photoboothCount = Number(row.photobooth_count ?? 0);
      const videoCount = Number(row.video_count ?? 0);
      const audioCount = Number(row.audio_count ?? 0);
      return {
        ...this.mapEvent(row),
        polaroidCount,
        photoboothCount,
        videoCount,
        audioCount,
        countsByKind: {
          polaroid: polaroidCount,
          photobooth: photoboothCount,
          video: videoCount,
          audio: audioCount,
        },
        totalLikes: Number(row.total_likes ?? 0),
        hostEmail: row.host_email != null ? String(row.host_email) : null,
        hostName: row.host_name != null ? String(row.host_name) : null,
      };
    });

    return {
      items,
      total: Number(countRes.rows[0]?.total ?? items.length),
    };
  }

  async adminUpdateEvent(slug: string, input: AdminUpdateEventInput): Promise<WeddingEvent | null> {
    const normalized = slug.toLowerCase();
    const setClauses: string[] = [];
    const params: unknown[] = [];

    if (input.paymentStatus !== undefined) {
      params.push(input.paymentStatus);
      setClauses.push(`payment_status = $${params.length}`);
      if (input.paymentStatus === 'paid') {
        setClauses.push('paid_at = COALESCE(paid_at, NOW())');
      } else {
        setClauses.push('paid_at = NULL');
      }
    }
    if (input.uploadsLocked !== undefined) {
      params.push(input.uploadsLocked);
      setClauses.push(`uploads_locked = $${params.length}`);
    }

    if (setClauses.length === 0) return this.getEventBySlug(normalized);

    params.push(normalized);
    const result = await this.pool.query(
      `UPDATE events SET ${setClauses.join(', ')} WHERE slug = $${params.length} RETURNING *`,
      params
    );
    if (result.rows.length === 0) return null;

    const event = this.mapEvent(result.rows[0]);
    if (this.redis) {
      await this.redis.del(`event:slug:${event.slug}`);
    }
    return event;
  }

  async deleteEvent(eventId: string): Promise<DeleteEventResult | null> {
    if (!isUuid(eventId)) return null;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const eventRes = await client.query('SELECT * FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      if (eventRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return null;
      }

      const event = this.mapEvent(eventRes.rows[0]);
      const photoRes = await client.query(
        'SELECT object_key, poster_key FROM photos WHERE event_id = $1',
        [eventId]
      );

      const keySet = new Set<string>(collectThemeObjectKeys(event.themeConfig));
      for (const row of photoRes.rows) {
        if (row.object_key) keySet.add(String(row.object_key));
        if (row.poster_key) keySet.add(String(row.poster_key));
      }

      await client.query('DELETE FROM events WHERE id = $1', [eventId]);
      await client.query('COMMIT');

      if (this.redis) {
        await this.redis.del(
          `event:slug:${event.slug}`,
          `event:count:${event.id}:polaroid`,
          `event:count:${event.id}:photobooth`,
          `event:count:${event.id}:video`,
          `event:count:${event.id}:audio`
        );
      }

      return {
        event,
        deletedMediaCount: photoRes.rows.length,
        objectKeys: Array.from(keySet),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listAllUsersAdmin(resolveRole: RoleResolver = defaultRoleResolver): Promise<AdminUserSummary[]> {
    const result = await this.pool.query(
      `SELECT
         hp.id,
         hp.email,
         hp.name,
         hp.created_at,
         hp.last_seen_at,
         COUNT(DISTINCT e.id)::int AS event_count,
         COUNT(DISTINCT e.id) FILTER (WHERE e.payment_status = 'paid')::int AS paid_event_count,
         COALESCE(SUM(e.photo_count), 0)::int AS total_media_count
       FROM host_profiles hp
       LEFT JOIN events e ON e.host_user_id = hp.id
       GROUP BY hp.id
       ORDER BY hp.created_at DESC`
    );

    return result.rows.map((row) => {
      const id = String(row.id);
      const email = String(row.email);
      return {
        id,
        email,
        name: String(row.name),
        role: resolveRole(id, email),
        eventCount: Number(row.event_count ?? 0),
        paidEventCount: Number(row.paid_event_count ?? 0),
        totalMediaCount: Number(row.total_media_count ?? 0),
        createdAt:
          row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        lastSeenAt:
          row.last_seen_at instanceof Date ? row.last_seen_at.toISOString() : String(row.last_seen_at),
      };
    });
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
