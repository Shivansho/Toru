'use client';
import { useEffect, useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { post } from '@/api';
import { useStudent } from './AuthGuard';
import { LEGAL_VERSIONS } from '@shared/core';

export function Brand() {
  return (
    <a className="brand" href="/">
      <img src="/toru.svg" width="38" height="38" alt="" />
      toru
    </a>
  );
}
function Skyline() {
  return (
    <svg className="sky" aria-hidden="true" viewBox="0 0 670 340" fill="none">
      <defs>
        <pattern id="windows" width="25" height="29" patternUnits="userSpaceOnUse">
          <rect x="4" y="5" width="11" height="16" rx="2" fill="#43776a" />
          <path d="M4 12h11M9 5v16" stroke="#244e42" strokeWidth="2" />
        </pattern>
        <pattern id="glow" width="54" height="47" patternUnits="userSpaceOnUse">
          <path d="M9 18v-5a6 6 0 0 1 12 0v5" fill="#f8dc94" />
        </pattern>
      </defs>
      <circle cx="552" cy="73" r="57" fill="#ffe3a8" />
      <circle cx="552" cy="73" r="75" stroke="#ffe3a8" strokeOpacity=".2" />
      {[...Array(26)].map((_, i) => (
        <path
          key={i}
          transform={
            'translate(' +
            (((i * 173) % 647) + 8) +
            ' ' +
            (((i * 71 + i * i * 23) % 140) + 12) +
            ') scale(' +
            (i % 4 ? 0.26 : 0.8) +
            ')'
          }
          d="M0 -9Q1 0 9 0Q0 1 0 9Q-1 0 -9 0Q0 -1 0 -9"
          fill="#f7ffd1"
        />
      ))}
      <path d="M0 201Q123 50 302 200Q451 79 670 148V340H0" fill="#386859" />
      <path d="M0 235Q187 110 368 223Q569 98 670 207V340H0" fill="#254e46" />
      <g fill="#173b35" stroke="#83a794" strokeWidth="2">
        <path d="M62 315V173h145v-35h245v34h155v143Z" />
        <path d="M44 173l43-34h144v34zm405 0v-33h136l39 33z" />
        <path d="M87 186h496v104H87Z" fill="url(#windows)" stroke="none" />
        <path d="M100 185h420v95H100Z" fill="url(#glow)" stroke="none" />
        <path d="M285 173V91h85v82M278 91l49-49 50 49zM327 42V9l37 8-37 9" fill="#193e35" />
        <circle cx="327" cy="120" r="18" fill="#ffe5a5" />
        <path d="M327 105v15l10 5" stroke="#162f2b" strokeWidth="3" />
        <path d="M227 191h201v113H227zm-12 0 112-47 112 47z" />
        {[242, 277, 312, 347, 382].map((x) => (
          <path key={x} d={'M' + x + ' 291v-67a15 15 0 0 1 30 0v67'} fill="#346454" />
        ))}
        <path d="M206 294h242m-253 8h265m-278 8h290" strokeWidth="4" />
      </g>
      <path
        d="M0 244q28-40 60 0 47-24 65 36 41-12 70 33h286q17-52 62-40 15-62 69-37 41-43 58-13v118H0"
        fill="#0c2924"
      />
      <g className="float">
        <path d="M64 152a79 79 0 1 1 43 70l-47 12Z" fill="#ccfa85" stroke="#0c2924" strokeWidth="6" />
        <g fill="#102f29">
          <ellipse cx="159" cy="146" rx="10" ry="21" />
          <ellipse cx="193" cy="146" rx="10" ry="21" />
        </g>
        <path d="M162 182q13 13 26 0" stroke="#102f29" strokeWidth="5" strokeLinecap="round" />
      </g>
      <g className="float later">
        <path d="M553 220a61 61 0 1 0-31 54l35 9Z" fill="#c8b7ff" stroke="#0c2924" strokeWidth="6" />
        <path
          d="M449 219q8-20 17 0m13 0q9-20 17 0"
          stroke="#102f29"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path d="M461 237q12 29 25 0" fill="#102f29" />
      </g>
      <g transform="translate(411 65)">
        <rect width="74" height="40" rx="20" fill="#fcf9ec" />
        {[21, 37, 53].map((x) => (
          <circle key={x} cx={x} cy="20" r="4" fill="#15362e" />
        ))}
      </g>
    </svg>
  );
}

type Stage = 'login' | 'age' | 'alias' | 'consent';
export default function Welcome({ stage, campus }: { stage: Stage; campus?: string }) {
  const user = useStudent(),
    router = useRouter();
  const [email, setEmail] = useState(''),
    [mode, setMode] = useState<'login' | 'register' | 'reset' | 'setup' | 'sent'>('login'),
    [password, setPassword] = useState(''),
    [token, setToken] = useState(''),
    [notice, setNotice] = useState(''),
    [dob, setDob] = useState(''),
    [alias, setAlias] = useState(user?.alias || ''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (stage !== 'login') return;
    const setup = new URLSearchParams(location.hash.slice(1)).get('setup');
    if (setup) {
      history.replaceState(null, '', location.pathname);
      setMode('setup');
      setToken(setup);
    }
  }, [stage]);
  function switchTo(next: 'login' | 'register' | 'reset' | 'sent') {
    setMode(next);
    setNotice('');
    setPassword('');
    setToken('');
    setError('');
  }
  async function randomize() {
    const result = await post('onboarding/alias');
    setAlias(result.alias);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      if (stage === 'login') {
        if (mode === 'sent') return switchTo('login');
        if (mode === 'setup') {
          const result = await post('auth/set-password', { token, password });
          if (result.reset) {
            switchTo('login');
            setNotice('Password updated. Sign in with your new password.');
          } else location.replace('/');
          return;
        }
        if (mode === 'register' || mode === 'reset') {
          await post('auth/request-link', { email, purpose: mode });
          switchTo('sent');
          return;
        }
        await post('auth/login', { email, password });
        router.replace('/');
      } else if (stage === 'age') {
        const result = await post('onboarding/age-check', { dob });
        setDob('');
        if (!result.verified) {
          setError(result.message);
          return;
        }
        router.replace('/onboarding/alias');
      } else if (stage === 'alias') {
        if (!alias) return randomize();
        router.replace('/onboarding/consent');
      } else {
        for (const [document, version] of Object.entries(LEGAL_VERSIONS))
          await post('onboarding/consent', { document, version });
        router.replace('/app');
      }
    });
  }
  const titles = {
    login: {
      login: 'Welcome back',
      register: 'Join your campus',
      reset: 'Reset password',
      setup: 'Choose a password',
      sent: 'Check your inbox',
    }[mode],
    age: 'Are you 18 or older?',
    alias: 'Meet your alias',
    consent: 'Before you chat',
  };
  const actions = {
    login: {
      login: 'Sign in',
      register: 'Send verification link',
      reset: 'Send reset link',
      setup: 'Save password',
      sent: 'Back to sign in',
    }[mode],
    age: 'Confirm age',
    alias: alias ? 'Keep this alias' : 'Generate my alias',
    consent: 'Enter Toru',
  };
  return (
    <main className="welcome">
      <header>
        <Brand />
        <a href="/legal/anonymity-explainer">How anonymity works</a>
      </header>
      <div className="entrance">
        <section className="poster">
          <p className="kicker">
            <i /> STUDENT CHAT &nbsp; / &nbsp; 18+
          </p>
          <h1>
            Your campus.
            <br />
            <em>Your alias.</em>
          </h1>
          <p>Join the campus room or chat one on one. Your classmates see only your alias.</p>
          <Skyline />
        </section>
        <section className="paper">
          <div className="eyebrow">
            {stage === 'login'
              ? campus || 'STUDENT SIGN-IN'
              : 'STEP 0' + ['login', 'age', 'alias', 'consent'].indexOf(stage) + ' / 03'}
          </div>
          <h2>{titles[stage]}</h2>
          <form onSubmit={submit}>
            {stage === 'login' && (
              <>
                {notice && <p role="status">{notice}</p>}
                {mode === 'sent' ? (
                  <p role="status">
                    If eligible, you’ll receive a private link at <strong>{email}</strong>. Open it
                    within 15 minutes. Check spam or contact the administrator if it doesn’t arrive.
                  </p>
                ) : (
                  <>
                    {mode === 'register' && (
                      <p>Verify your student email once, then choose a password for Toru.</p>
                    )}
                    {mode === 'reset' && (
                      <p>We’ll send a private reset link to your registered address.</p>
                    )}
                    {mode !== 'setup' && (
                      <label>
                        College email
                        <input
                          type="email"
                          required
                          autoComplete="username"
                          autoCapitalize="none"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Your student email"
                        />
                      </label>
                    )}
                    {mode === 'setup' && (
                      <p>
                        Choose at least 15 characters. Use a different password from your university
                        account.
                      </p>
                    )}
                    {(mode === 'login' || mode === 'setup') && (
                      <label>
                        Toru password
                        <input
                          type="password"
                          required
                          minLength={15}
                          maxLength={128}
                          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                      </label>
                    )}
                  </>
                )}
              </>
            )}
            {stage === 'age' && (
              <>
                <p>
                  Toru is for adults. We save the result of this check and discard your date of birth.
                </p>
                <label>
                  Date of birth
                  <input
                    type="date"
                    value={dob}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setDob(e.target.value)}
                    required
                  />
                </label>
              </>
            )}
            {stage === 'alias' && (
              <>
                <p>Your random alias appears in the campus room. Keep your real name private.</p>
                {alias && <div className="alias">{alias}</div>}
              </>
            )}
            {stage === 'consent' && (
              <>
                <p>
                  Toru retains your encrypted email for account safety. Keep personal details out of chat
                  and report abuse.
                </p>
                <div className="terms">
                  <a href="/legal/terms-of-use" target="_blank">
                    Terms of use
                  </a>
                  <a href="/legal/privacy-policy" target="_blank">
                    Privacy policy
                  </a>
                  <a href="/legal/community-guidelines" target="_blank">
                    Community guidelines
                  </a>
                </div>
                <label className="agree">
                  <input type="checkbox" required /> I’ve read and agree to all three documents.
                </label>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? 'Please wait…' : actions[stage]}
              <span>→</span>
            </button>
          </form>
          {stage === 'login' && (
            <div className="more">
              {mode === 'login' ? (
                <>
                  <button disabled={busy} onClick={() => switchTo('register')}>
                    Create account
                  </button>
                  <button disabled={busy} onClick={() => switchTo('reset')}>
                    Forgot password?
                  </button>
                </>
              ) : mode === 'sent' ? (
                <a href="/legal/grievance-officer">Get help</a>
              ) : (
                <button disabled={busy} onClick={() => switchTo('login')}>
                  Back to sign in
                </button>
              )}
            </div>
          )}
          {stage === 'alias' && alias && (
            <button className="link" disabled={busy} onClick={() => run(randomize)}>
              Try another alias
            </button>
          )}
          {stage === 'login' ? (
            <div className="privacy">
              <svg
                width="22"
                height="24"
                viewBox="0 0 22 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              >
                <path d="M11 2 2 6v6q1 6 9 10 8-4 9-10V6Z" />
                <path d="m7 12 3 3 5-6" />
              </svg>
              <span>
                Other students see your alias. <a href="/legal/grievance-officer">Help and complaints</a>
              </span>
            </div>
          ) : (
            <button
              className="link"
              onClick={() =>
                run(async () => {
                  await post('auth/logout');
                  location.assign('/login');
                })
              }
            >
              Sign out
            </button>
          )}
        </section>
      </div>
      <footer>
        <span>© Toru</span>
        <a href="/legal/privacy-policy">Privacy</a>
        <a href="/legal/terms-of-use">Terms</a>
        <a href="/legal/community-guidelines">Guidelines</a>
      </footer>
    </main>
  );
}
