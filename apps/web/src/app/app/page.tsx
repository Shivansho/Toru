'use client';
import { useRef, useEffect, useState, FormEvent } from 'react';
import { io, Socket } from 'socket.io-client';
import { Brand } from '@/components/Welcome';
import { useStudent } from '@/components/AuthGuard';
import { api, post } from '@/api';
type Mode = 'Campus room' | 'One to one' | 'Recent chats' | 'Settings';
type Message = {
  id: string;
  body: string;
  alias?: string;
  mine?: boolean;
  createdAt: string;
  sessionId?: string;
};
type Ref = { globalMessageId?: string; sessionId?: string };
type Session = { sessionId: string; startedAt: string; endedAt?: string };
const modes: Mode[] = ['Campus room', 'One to one', 'Recent chats', 'Settings'];
const clock = (time: string) =>
  new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function SymbolIcon({ index }: { index: number }) {
  return (
    <svg
      aria-hidden
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={
          [
            'M4 4h16v13H9l-5 4Z M8 9h8m-8 4h5',
            'M3 7h4c4 0 5 10 10 10h4m-3-3 3 3-3 3M3 17h4l3-3m4-5 3-2h4m-3-3 3 3-3 3',
            'M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5m4-1v6l4 2',
            'M4 7h3m4 0h9M4 17h9m4 0h3M7 5h4v4H7zm6 10h4v4h-4z',
          ][index]
        }
      />
    </svg>
  );
}
export default function Chat() {
  const user = useStudent()!;
  const socket = useRef<Socket | null>(null),
    bottom = useRef<HTMLDivElement>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mode, view] = useState<Mode>('Campus room'),
    [online, count] = useState(0),
    [connected, connect] = useState(false);
  const [global, room] = useState<Message[]>([]),
    [direct, chat] = useState<Message[]>([]),
    [sid, session] = useState(''),
    [typing, type] = useState(false);
  const [status, setStatus] = useState<'idle' | 'waiting' | 'active' | 'ended'>('idle'),
    [same, year] = useState(false),
    [widen, offer] = useState(false);
  const [text, write] = useState(''),
    [notice, tell] = useState(''),
    [recent, list] = useState<Session[]>([]),
    [blocked, blocks] = useState<{ alias: string }[]>([]);
  const [target, choose] = useState<Ref | null>(null),
    [reason, change] = useState('harassment'),
    [saving, save] = useState(false);
  const campus = mode === 'Campus room',
    privateRoom = mode === 'One to one',
    talking = campus || (privateRoom && status === 'active');
  const messages = campus ? global : direct;
  async function readList(path: string) {
    const r = await api('/api/chat/' + path);
    if (!r.ok) throw Error('Cannot load this view.');
    return r.json();
  }
  function history() {
    readList('global/history')
      .then((rows: Message[]) =>
        room((prev) =>
          Array.from(new Map([...rows, ...prev].map((m) => [m.id, m])).values()).slice(-100),
        ),
      )
      .catch(() => tell('Could not load campus history.'));
  }
  useEffect(() => {
    const s = io(
      location.protocol === 'https:' ? location.origin : process.env.NEXT_PUBLIC_API_URL ||
        (location.hostname === 'localhost' || location.hostname === '127.0.0.1'
          ? location.origin.replace(':3000', ':4000')
          : location.origin),
      { withCredentials: true },
    );
    socket.current = s;
    s.on('connect', () => {
      connect(true);
      tell('');
      history();
    });
    s.on('connect_error', (e) => {
      connect(false);
      tell(e.message);
    });
    s.on('disconnect', () => {
      connect(false);
      setStatus('idle');
      tell('Disconnected. Refresh to reconnect or sign in again.');
    });
    s.on('error', (e) => {
      tell(e.message);
      if (e.code === 'EXPIRED') location.replace('/login');
    });
    s.on('online-count', count);
    s.on('global:receive', (msg: Message) =>
      room((rows) => [...rows.filter((m) => m.id !== msg.id), msg].slice(-100)),
    );
    s.on('global:delete', ({ id }) => room((rows) => rows.filter((m) => m.id !== id)));
    s.on('match:joined', ({ sessionId }) => {
      session(sessionId);
      chat([]);
      write('');
      type(false);
      offer(false);
      view('One to one');
      setStatus('active');
    });
    s.on('match:ended', () => {
      setStatus((prev) => (prev === 'waiting' ? 'waiting' : 'ended'));
      type(false);
      write('');
      chat([]);
    });
    s.on('match:widen-offer', () => offer(true));
    s.on('session:receive', (msg: Message) => {
      chat((rows) => [...rows, msg].slice(-150));
      type(false);
    });
    s.on('session:typing', (data) => type(data.isTyping));
    return () => {
      if (timer.current) clearTimeout(timer.current);
      s.disconnect();
    };
  }, []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages, mode, typing]);
  useEffect(() => {
    if (mode === 'Recent chats')
      readList('recent')
        .then(list)
        .catch(() => tell('Could not load recent chats.'));
    if (mode === 'Settings')
      readList('blocks')
        .then(blocks)
        .catch(() => tell('Could not load blocks.'));
  }, [mode]);
  function select(next: Mode) {
    if (next === mode) return;
    if (status === 'active' && !confirm('End your one-to-one chat and switch rooms?')) return;
    if (status === 'active') socket.current?.emit('match:leave', {});
    if (status === 'waiting') socket.current?.emit('match:cancel', {});
    setStatus('idle');
    view(next);
    write('');
    tell('');
  }
  function search(filter = same) {
    year(filter);
    offer(false);
    setStatus('waiting');
    socket.current?.emit('match:search', { filter: filter ? 'SAME_YEAR' : 'ANY' });
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!socket.current?.connected || !text.trim()) return;
    socket.current?.emit(campus ? 'global:send' : 'session:message', { body: text.trim() });
    write('');
    tell('');
  }
  async function act(action: () => Promise<void>) {
    save(true);
    try {
      await action();
      choose(null);
    } catch (e) {
      tell(e instanceof Error ? e.message : 'Try again.');
      choose(null);
    } finally {
      save(false);
    }
  }
  function safety(block: boolean) {
    void act(async () => {
      await post(block ? 'chat/blocks' : 'chat/reports', block ? target : { ...target, reason });
      if (block) {
        room([]);
        history();
        if (status === 'active') socket.current?.emit('match:leave', {});
      }
      tell(block ? 'Student blocked.' : 'Report sent to the moderation team.');
    });
  }
  function logout(all = false) {
    void act(async () => {
      await post(all ? 'auth/logout-all' : 'auth/logout');
      location.replace('/login');
    });
  }
  return (
    <main className="workspace">
      <aside>
        <Brand />
        <div className="identity">
          <div className="avatar">{user.alias.slice(0, 1)}</div>
          <div>
            <b>{user.alias}</b>
            <small>{user.college}</small>
          </div>
        </div>
        <nav>
          {modes.map((m, i) => (
            <button key={m} aria-current={mode === m ? 'page' : undefined} onClick={() => select(m)}>
              <SymbolIcon index={i} />
              {m}
            </button>
          ))}
        </nav>
        <div className="asideBottom">
          <a href="/legal/community-guidelines" target="_blank">
            Community guidelines
          </a>
          <button onClick={() => logout()}>Sign out</button>
        </div>
      </aside>
      <section className="desk">
        <header>
          <div>
            <h1>{mode}</h1>
            <div className="status">
              <i className={connected ? 'on' : ''} />
              {connected ? online + ' online · ' + user.college : 'Offline'}
            </div>
          </div>
          {privateRoom && status === 'active' ? (
            <div className="actions">
              <button onClick={() => choose({ sessionId: sid })}>Safety</button>
              <button
                onClick={() => {
                  socket.current?.emit('match:leave', {});
                  search();
                }}
              >
                Skip
              </button>
              <button onClick={() => socket.current?.emit('match:leave', {})}>End chat</button>
            </div>
          ) : (
            <button className="who" onClick={() => select('Settings')}>
              {user.alias}
            </button>
          )}
        </header>
        {notice && (
          <div className="notice" role="status">
            {notice}
            <button aria-label="Dismiss" onClick={() => tell('')}>
              ×
            </button>
          </div>
        )}
        {talking ? (
          <>
            <div className="stream">
              <div className="ribbon">
                {campus
                  ? 'Only verified students from your campus can join.'
                  : 'You’re connected. Keep names and contact details private.'}
              </div>
              {!messages.length && (
                <div className="empty">
                  <div className="orb">··</div>
                  <h2>{campus ? 'Start the conversation' : 'Say hello'}</h2>
                  <p>
                    {campus
                      ? 'Ask about a club, a class or a favourite spot on campus.'
                      : 'A fellow student is here. What made you smile today?'}
                  </p>
                </div>
              )}
              {messages
                .filter((m) => campus || m.sessionId === sid)
                .map((m) => {
                  const mine = campus ? m.alias === user.alias : m.mine;
                  return (
                    <div className={'row ' + (mine ? 'mine' : '')} key={m.id}>
                      <div className="msg">
                        <div className="info">
                          <b>{mine ? 'You' : m.alias || 'Student'}</b>
                          <time>{clock(m.createdAt)}</time>
                          {!mine && (
                            <button
                              aria-label="Report or block"
                              onClick={() =>
                                choose(campus ? { globalMessageId: m.id } : { sessionId: sid })
                              }
                            >
                              •••
                            </button>
                          )}
                        </div>
                        <div className="bubble">{m.body}</div>
                      </div>
                    </div>
                  );
                })}
              {privateRoom && typing && <small>Typing…</small>}
              <div ref={bottom} />
            </div>
            <form className="composer" onSubmit={submit}>
              <input
                aria-label="Message"
                autoComplete="off"
                placeholder={campus ? 'Message the campus room…' : 'Write a message…'}
                value={text}
                maxLength={500}
                onChange={(e) => {
                  write(e.target.value);
                  if (privateRoom) {
                    if (!timer.current) socket.current?.emit('session:typing', { isTyping: true });
                    if (timer.current) clearTimeout(timer.current);
                    timer.current = setTimeout(() => {
                      socket.current?.emit('session:typing', { isTyping: false });
                      timer.current = null;
                    }, 1200);
                  }
                }}
              />
              {text.length > 400 && <small>{500 - text.length}</small>}
              <button aria-label="Send" disabled={!connected || !text.trim()}>
                ↑
              </button>
            </form>
          </>
        ) : (
          <div className="scroll">
            <div className="pane">
              {privateRoom &&
                (status === 'waiting' ? (
                  <>
                    <div className="orb pulse">··</div>
                    <h2>Finding a student…</h2>
                    <p>{same ? 'Searching your year.' : 'Searching across your campus.'}</p>
                    {widen && (
                      <button className="primary" onClick={() => search(false)}>
                        Try all years
                      </button>
                    )}
                    <button
                      className="plain"
                      onClick={() => {
                        socket.current?.emit('match:cancel', {});
                        setStatus('idle');
                      }}
                    >
                      Cancel search
                    </button>
                  </>
                ) : (
                  <>
                    <div className="orb">··</div>
                    <h2>{status === 'ended' ? 'Chat ended' : 'Meet someone new'}</h2>
                    <p>
                      Talk privately with another verified student from your campus. Neither of you sees
                      the other’s email or year.
                    </p>
                    <label>
                      Match with
                      <select
                        value={same ? 'same' : 'all'}
                        onChange={(e) => year(e.target.value === 'same')}
                      >
                        <option value="all">Any year</option>
                        <option value="same">My year</option>
                      </select>
                    </label>
                    <button className="primary" disabled={!connected} onClick={() => search()}>
                      Find someone <span>→</span>
                    </button>
                    {status === 'ended' && (
                      <button className="plain" onClick={() => choose({ sessionId: sid })}>
                        Report or block
                      </button>
                    )}
                  </>
                ))}
              {mode === 'Recent chats' && (
                <>
                  <h2>Recent chats</h2>
                  <p>
                    You can report or block a past match here. Message contents stay out of this list.
                  </p>
                  {!recent.length && <p>No recent matches.</p>}
                  {recent.map((r) => (
                    <div className="item" key={r.sessionId}>
                      {new Date(r.startedAt).toLocaleString()}{' '}
                      <button onClick={() => choose({ sessionId: r.sessionId })}>Safety</button>
                    </div>
                  ))}
                </>
              )}
              {mode === 'Settings' && (
                <>
                  <h2>{user.alias}</h2>
                  <p>{user.college} · Verified student</p>
                  <button
                    className="plain"
                    onClick={() =>
                      act(async () => {
                        await post('onboarding/alias');
                        location.reload();
                      })
                    }
                  >
                    Generate a new alias
                  </button>
                  <a className="plain" href="/onboarding/year">
                    Correct year of study
                  </a>
                  <a className="plain" href="/legal/privacy-policy" target="_blank">
                    Privacy policy
                  </a>
                  <h3>Blocked students</h3>
                  {!blocked.length && <p>No blocked students.</p>}
                  {blocked.map((b) => (
                    <div key={b.alias} className="item">
                      {b.alias}
                      <button
                        onClick={() =>
                          act(async () => {
                            const res = await api('/api/chat/blocks/' + encodeURIComponent(b.alias), {
                              method: 'DELETE',
                            });
                            if (!res.ok) throw Error('Could not unblock.');
                            blocks(await readList('blocks'));
                            history();
                          })
                        }
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                  <button className="primary" disabled={saving} onClick={() => logout()}>
                    Sign out
                  </button>
                  <button className="plain" disabled={saving} onClick={() => logout(true)}>
                    Sign out on all devices
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </section>
      {target && (
        <div className="shade">
          <section
            className="pane"
            role="dialog"
            aria-modal="true"
            aria-label="Chat safety"
            onKeyDown={(e) => {
              if (e.key === 'Escape') choose(null);
            }}
          >
            <h2>Chat safety</h2>
            <p>Send a report to the moderation team, or block this student to prevent future matches.</p>
            <label>
              Reason for report
              <select autoFocus value={reason} onChange={(e) => change(e.target.value)}>
                {[
                  'harassment',
                  'spam',
                  'threats_or_violence',
                  'sexual_content',
                  'suspected_minor',
                  'self_harm',
                  'other',
                ].map((r) => (
                  <option key={r} value={r}>
                    {r.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
            <button disabled={saving} className="primary" onClick={() => safety(false)}>
              Send report
            </button>
            <button disabled={saving} className="plain" onClick={() => safety(true)}>
              Block student
            </button>
            <button className="plain" onClick={() => choose(null)}>
              Cancel
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
