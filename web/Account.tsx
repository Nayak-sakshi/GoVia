import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CarFront, UserRound, LogOut } from 'lucide-react';
import { api, type User } from './api';

type Props = { run: (fn: () => Promise<void>) => void; busy: boolean; done: (user: User) => void };
export function Login({ mode, done, run, busy }: { mode: 'login' | 'signup' | 'drive' } & Props) {
  const [register, setRegister] = useState(mode !== 'login');
  const [role, setRole] = useState(mode === 'drive' ? 'DRIVER' : 'RIDER');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { email, password, name } = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      if (register) {
        await api('/auth/register', { email, password, name, role });
        setRegister(false);
      }
      const result = await api<{ accessToken: string }>('/auth/login', { email, password });
      sessionStorage.setItem('token', result.accessToken);
      done(await api<User>('/users/me'));
    });
  }
  return (
    <form onSubmit={submit}>
      <h1>{register ? 'Create account' : 'Log in'}</h1>
      {register && (
        <>
          <div className="segment">
            {['RIDER', 'DRIVER'].map((r) => (
              <button type="button" key={r} className={role === r ? 'active' : ''} onClick={() => setRole(r)}>
                {r === 'RIDER' ? (
                  <>
                    <UserRound />
                    Rider
                  </>
                ) : (
                  <>
                    <CarFront />
                    Driver
                  </>
                )}
              </button>
            ))}
          </div>
          <label>
            Full name
            <input name="name" autoComplete="name" maxLength={100} required />
          </label>
        </>
      )}
      <label>
        Email
        <input name="email" autoComplete="email" type="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          autoComplete={register ? 'new-password' : 'current-password'}
          type="password"
          minLength={12}
          maxLength={128}
          placeholder="At least 12 characters"
          required
        />
      </label>
      <button disabled={busy} className="primary">
        {register ? 'Create account' : 'Log in'}
        <ArrowRight />
      </button>
      <button type="button" className="link" onClick={() => setRegister(!register)}>
        {register ? 'Already a member? Log in' : 'New to GoVia? Sign up'}
      </button>
    </form>
  );
}
export function Profile({ user, done, logout, run, busy }: { user: User; logout: () => void } & Props) {
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => {
    if (user.role === 'RIDER')
      run(async () => setPhone((await api<{ phone: string | null }>('/riders/me')).phone ?? ''));
  }, []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const name = new FormData(e.currentTarget).get('name');
        run(async () => {
          if (phone !== null) await api('/riders/me', { phone: phone || null }, 'PATCH');
          done(await api<User>('/users/me', { name }, 'PATCH'));
        });
      }}
    >
      <h1>Account</h1>
      <p>
        {user.email} · {user.role.toLowerCase()}
      </p>
      <label>
        Name
        <input name="name" required maxLength={100} defaultValue={user.name} />
      </label>
      {phone !== null && (
        <label>
          Phone
          <input
            type="tel"
            placeholder="+919876543210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
      )}
      <button className="primary" disabled={busy}>
        Save changes
      </button>
      <button className="link" type="button" onClick={logout}>
        <LogOut />
        Log out
      </button>
    </form>
  );
}
