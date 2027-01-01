'use client';
import { useState, FormEvent } from 'react';
import { post } from '@/api';
import { useRouter } from 'next/navigation';

export default function AdminLogin() {
  const router = useRouter();
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    fail('');
    try {
      await post('admin/auth/login', Object.fromEntries(form));
      router.replace('/admin/overview');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }
  const field =
    'block w-full mt-2 bg-[#102f29] border border-white/30 rounded-lg px-4 py-3 text-white focus:outline-[#cbfc80]';
  return (
    <main className="min-h-dvh flex items-center justify-center bg-[#102f29] px-4">
      <div className="max-w-md w-full bg-[#173e35] p-8 rounded-2xl text-white">
        <h1 className="text-3xl font-black text-[#cbfc80]">toru / admin</h1>
        <p className="mt-2 mb-7 text-slate-200">Review reports and manage your campus.</p>
        <form onSubmit={submit} className="grid gap-5">
          <label>
            Admin email
            <input name="email" type="email" autoComplete="username" required className={field} />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={15}
              maxLength={128}
              autoComplete="current-password"
              required
              className={field}
            />
          </label>
          <details>
            <summary className="cursor-pointer text-sm text-slate-200">
              Authenticator (if enrolled)
            </summary>
            <label>
              Authenticator code
              <input name="totp" inputMode="numeric" maxLength={6} className={field} />
            </label>
          </details>
          {error && (
            <p role="alert" className="text-red-200">
              {error}
            </p>
          )}
          <button disabled={busy} className="bg-[#cbfc80] text-[#102f29] font-bold py-3 rounded-lg">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <a className="text-center underline" href="/login">
            Student sign-in
          </a>
        </form>
      </div>
    </main>
  );
}
