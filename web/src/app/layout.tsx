import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';

// drawn by the braille institute to keep look-alike characters apart (0 and O, 1 I l).
// van ids, stop codes and times get read at a glance, so that's the job here.
// one face for everything. numbers use tabular figures so times and counts line up.
// kept in the repo (latin, variable weight, SIL OFL) because the google fonts fetch at build time kept failing
const sans = localFont({ src: './fonts/atkinson-next.woff2', weight: '200 800', variable: '--font-atkinson', display: 'swap' });

export const metadata: Metadata = {
  title: 'CurbPulse · loading zone conflicts for delivery fleets',
  description: 'Warns a delivery van before it reaches a loading zone that will be full, and suggests what to do instead. GPS through Condense, no street sensors.',
};

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#fffdf9' }, { media: '(prefers-color-scheme: dark)', color: '#1d1f22' }],
  width: 'device-width', initialScale: 1,
};

// runs before first paint so a saved light or dark choice never flashes the other one
const applyTheme = `try{var t=localStorage.getItem('curbpulse-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: applyTheme }} /></head>
      <body>{children}</body>
    </html>
  );
}
