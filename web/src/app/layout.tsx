import type { Metadata, Viewport } from 'next';
import { Overpass, Overpass_Mono } from 'next/font/google';
import './globals.css';

// overpass is based on Highway Gothic, the lettering on road signs
const overpass = Overpass({ subsets: ['latin'], variable: '--font-overpass', display: 'swap' });
const overpassMono = Overpass_Mono({ subsets: ['latin'], variable: '--font-overpass-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'CurbPulse · curb clash alerts for delivery fleets',
  description: 'Sees two delivery vans heading for the same small curb and warns the later one before it gets there. Live GPS through Condense, no street sensors.',
};

export const viewport: Viewport = { themeColor: '#121315', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${overpass.variable} ${overpassMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
