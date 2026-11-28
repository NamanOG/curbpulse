import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';

// drawn by the braille institute to keep look-alike characters apart (0 and O, 1 I l).
// van ids, stop codes and times get read at a glance, so that's the job here.
// sans for words, mono for anything curbpulse measured or calculated.
// kept in the repo (latin, variable weight, SIL OFL) because the google fonts fetch at build time kept failing
const sans = localFont({ src: './fonts/atkinson-next.woff2', weight: '200 800', variable: '--font-atkinson', display: 'swap' });
const mono = localFont({ src: './fonts/atkinson-mono.woff2', weight: '200 800', variable: '--font-atkinson-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'CurbPulse · loading zone conflicts for delivery fleets',
  description: 'Warns a delivery van before it reaches a loading zone that will be full, and suggests what to do instead. GPS through Condense, no street sensors.',
};

export const viewport: Viewport = { themeColor: '#ebe8e1', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
