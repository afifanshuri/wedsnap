import Link from 'next/link';
import { ArrowRight, Camera, QrCode, ShieldCheck, Zap } from 'lucide-react';
import { HeroPreviewCarousel } from '@/components/HeroPreviewCarousel';
import { HomeHeaderNav } from '@/components/HomeHeaderNav';
import { WedSnapBrand } from '@/components/WedSnapBrand';

export default function HomePage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#faf8f5]">
      <header className="relative z-30 mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-6 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-[44px] shrink-0 items-center text-[#1f1c1a] transition hover:text-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
        >
          <WedSnapBrand size="md" />
        </Link>
        <HomeHeaderNav />
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pb-20 lg:pt-12">
        <section className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#f2e6df] px-4 py-1.5 text-xs font-semibold tracking-wider text-[#9e533b] uppercase">
              Built for 1,000+ concurrent wedding guests
            </span>

            <h1 className="font-serif-display mt-6 text-4xl leading-tight font-semibold text-[#1f1c1a] sm:text-5xl lg:text-6xl">
              Every candid moment, captured together in real time.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#665e57] sm:text-lg">
              Guests scan a single QR code at their table and upload full-resolution photos
              straight from their phones—no app download, no login friction, and zero lag even
              when hundreds of guests snap at once.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/register"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                Create Your Gallery
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/e/maya-and-liam"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-white px-6 py-3 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#f4eee6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                <Camera className="h-4 w-4 text-[#b86b52]" aria-hidden="true" />
                Explore Live Demo Wedding
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <HeroPreviewCarousel />
          </div>
        </section>

        <section
          aria-label="Platform highlights"
          className="mt-14 grid gap-5 sm:mt-16 sm:grid-cols-3 lg:mt-20"
        >
          <div className="rounded-2xl border border-[#e9e2d8] bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-md sm:p-6">
            <span className="inline-flex rounded-xl bg-[#f2e6df] p-2.5 text-[#b86b52]">
              <Zap className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-sm font-semibold text-[#1f1c1a]">
              Instant Full-Res Uploads
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#665e57]">
              Guests snap and upload original-quality photos straight from their phone
              browser—no app download or compression.
            </p>
          </div>

          <div className="rounded-2xl border border-[#e9e2d8] bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-md sm:p-6">
            <span className="inline-flex rounded-xl bg-[#f2e6df] p-2.5 text-[#b86b52]">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-sm font-semibold text-[#1f1c1a]">
              One-Scan Table QR Codes
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#665e57]">
              Generate print-ready table cards in one click. Works effortlessly on every
              iPhone and Android camera.
            </p>
          </div>

          <div className="rounded-2xl border border-[#e9e2d8] bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-md sm:p-6">
            <span className="inline-flex rounded-xl bg-[#f2e6df] p-2.5 text-[#b86b52]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-sm font-semibold text-[#1f1c1a]">
              Live Reception Photo Wall
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#665e57]">
              Watch candid moments appear on your reception screen and shared gallery
              seconds after guests take them.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#e9e2d8] bg-[#faf8f5]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1.5">
            <WedSnapBrand size="sm" />
            <p className="text-xs text-[#665e57]">
              Private QR-only access · Full-resolution originals · Zero guest sign-up.
            </p>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-2 sm:gap-4">
            <Link
              href="/e/maya-and-liam"
              className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium text-[#1f1c1a] transition hover:text-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:text-sm"
            >
              Demo Wedding
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium text-[#1f1c1a] transition hover:text-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:text-sm"
            >
              Couple Sign In
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium text-[#1f1c1a] transition hover:text-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:text-sm"
            >
              Create Account
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
