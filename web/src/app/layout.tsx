import type { Metadata, Viewport } from 'next';
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next } from 'next/font/google';
import './globals.css';

// drawn by the braille institute to keep look-alike characters apart (0 and O, 1 I l).
// van ids, stop codes and times get read at a glance, so that's the job here.
// sans for words, mono for anything curbpulse measured or calculated.
const sans = Atkinson_Hyperlegible_Next({ subsets: ['latin'], weight: ['400', '600', '700'], variable: '--font-atkinson', display: 'swap' });
const mono = Atkinson_Hyperlegible_Mono({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-atkinson-mono', display: 'swap' });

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
