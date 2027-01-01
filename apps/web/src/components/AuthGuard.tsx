'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/api';
type Student = {
  ageVerified: boolean;
  hasProfile: boolean;
  hasConsented: boolean;
  alias: string;
  college: string;
  status: string;
};
const StudentContext = createContext<Student | null>(null);
export function useStudent() {
  return useContext(StudentContext);
}
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    router = useRouter();
  const [state, set] = useState<{ path: string; user: Student | null } | null>(null);
  const [error, fail] = useState(false);
  const publicRoute = path === '/account' || path.startsWith('/admin') || path.startsWith('/legal/');
  useEffect(() => {
    if (publicRoute) return;
    const controller = new AbortController();
    api('/api/auth/me', { signal: controller.signal })
      .then(async (response) => {
        if (response.status !== 401 && !response.ok) throw Error();
        const user: Student | null = response.ok ? await response.json() : null;
        if (controller.signal.aborted) return;
        const next = !user
          ? '/login'
          : !user.ageVerified
            ? '/onboarding/age'
            : !user.hasProfile
              ? '/onboarding/alias'
              : !user.hasConsented
                ? '/onboarding/consent'
                : path === '/onboarding/year'
                  ? path
                  : '/app';
        if (next !== path) router.replace(next);
        else set({ path, user });
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [path, router, publicRoute]);
  if (publicRoute) return children;
  if (error)
    return (
      <main className="loading">
        Toru is offline. <button onClick={() => location.reload()}>Try again</button>
      </main>
    );
  if (state?.path !== path) return <main className="loading">Opening Toru…</main>;
  return <StudentContext.Provider value={state.user}>{children}</StudentContext.Provider>;
}
