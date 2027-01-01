import type { Metadata } from 'next';
import './globals.css';
import AuthGuard from '@/components/AuthGuard';
export const metadata: Metadata = {
  title: 'Toru · Campus chat',
  description: 'Join the campus conversation or meet another verified student one to one.',
  manifest: '/manifest.json',
  icons: { icon: '/toru.svg' },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthGuard>{children}</AuthGuard>
      </body>
    </html>
  );
}
