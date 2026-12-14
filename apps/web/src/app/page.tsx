import Link from 'next/link';
import { Camera, QrCode, ShieldCheck, Zap } from 'lucide-react';
import { CreateEventForm } from '@/components/CreateEventForm';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#faf8f5]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-6">
        <span className="font-serif-display text-2xl font-semibold text-[#1f1c1a]">
          WedSnap
        </span>
        <Link
          href="/e/maya-and-liam"
          className="rounded-full border border-[#dfd5c8] bg-white px-5 py-2 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#f4eee6]"
        >
          View Demo Gallery
        </Link>
      </header>

      <main className="mx-auto grid max-w-6xl items-start gap-12 px-4 pt-6 pb-20 sm:px-6 lg:grid-cols-12 lg:pt-12">
        <section className="lg:col-span-7">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#f2e6df] px-4 py-1.5 text-xs font-semibold tracking-wider text-[#9e533b] uppercase">
            Built for 1,000+ concurrent wedding guests
          </span>

          <h1 className="font-serif-display mt-6 text-4xl leading-tight font-semibold text-[#1f1c1a] sm:text-6xl">
            Every candid moment, captured together in real time.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#665e57] sm:text-lg">
            Guests scan a single QR code at their table and upload full-resolution photos
            straight from their phones—no app download, no login friction, and zero lag even
            when hundreds of guests snap at once.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/e/maya-and-liam"
              className="inline-flex items-center gap-2 rounded-full bg-[#1f1c1a] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#38332f]"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              Explore Live Demo Wedding
            </Link>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#e9e2d8] bg-white p-5">
              <Zap className="h-5 w-5 text-[#b86b52]" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-[#1f1c1a]">
                Direct-to-Cloud Uploads
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#665e57]">
                Presigned S3/R2 uploads bypass API bottlenecks so thousands of guests can upload
                simultaneously.
              </p>
            </div>

            <div className="rounded-2xl border border-[#e9e2d8] bg-white p-5">
              <QrCode className="h-5 w-5 text-[#b86b52]" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-[#1f1c1a]">
                Instant Table QR Codes
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#665e57]">
                Generate print-ready QR codes in one click. Works natively in iOS and Android
                browsers.
              </p>
            </div>

            <div className="rounded-2xl border border-[#e9e2d8] bg-white p-5">
              <ShieldCheck className="h-5 w-5 text-[#b86b52]" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-[#1f1c1a]">
                Real-Time Live Wall
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#665e57]">
                Server-Sent Events with Redis Pub/Sub stream new photos to every screen in
                milliseconds.
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5">
          <CreateEventForm />
        </section>
      </main>
    </div>
  );
}
