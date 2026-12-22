import type { Metadata } from 'next';
import { Inter, Playfair_Display, Schoolbell } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-playfair',
  display: 'swap',
});

const schoolbell = Schoolbell({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-handwriting',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'WedSnap — Live Wedding Photo Sharing & Guest Gallery',
  description:
    'Collect every candid wedding moment in real time. Built for thousands of guests to scan, snap, and share effortlessly.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable} ${schoolbell.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
