import type { Redis } from 'ioredis';
import type { EventThemeConfig, WeddingEvent, WeddingPhoto } from '@wedsnap/shared';

export type RealtimeEvent =
  | { type: 'photo.created'; photo: WeddingPhoto }
  | { type: 'photo.liked'; photoId: string; likes: number }
  | { type: 'photo.deleted'; photoId: string }
  | { type: 'event.themeUpdated'; themeConfig: EventThemeConfig }
  | {
      type: 'event.updated';
      event: Pick<
        WeddingEvent,
        'title' | 'coupleNames' | 'eventDate' | 'location' | 'welcomeMessage' | 'uploadsLocked' | 'paymentStatus'
      >;
    };

type Listener = (event: RealtimeEvent) => void;

/**
 * Lightweight SSE broadcast hub.
 * Uses local EventEmitter-style sets for single-instance mode, and bridges across
 * horizontally scaled API replicas via Redis Pub/Sub when Redis is configured.
 */
export class RealtimeHub {
  private channels = new Map<string, Set<Listener>>();
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;

  constructor(publisher: Redis | null, subscriber: Redis | null) {
    this.publisher = publisher;
    this.subscriber = subscriber;

    if (this.subscriber) {
      this.subscriber.psubscribe('wedsnap:event:*').catch(() => {});
      this.subscriber.on('pmessage', (_pattern, channel, message) => {
        const eventId = channel.replace('wedsnap:event:', '');
        try {
          const parsed = JSON.parse(message) as RealtimeEvent;
          this.dispatchLocal(eventId, parsed);
        } catch {
          // Ignore malformed payloads
        }
      });
    }
  }

  subscribe(eventId: string, listener: Listener): () => void {
    let set = this.channels.get(eventId);
    if (!set) {
      set = new Set();
      this.channels.set(eventId, set);
    }
    set.add(listener);

    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.channels.delete(eventId);
      }
    };
  }

  async publish(eventId: string, event: RealtimeEvent): Promise<void> {
    if (this.publisher) {
      await this.publisher.publish(`wedsnap:event:${eventId}`, JSON.stringify(event));
      return;
    }
    this.dispatchLocal(eventId, event);
  }

  private dispatchLocal(eventId: string, event: RealtimeEvent): void {
    const listeners = this.channels.get(eventId);
    if (!listeners) return;
    for (const listener of listeners) {
      listener(event);
    }
  }
}
