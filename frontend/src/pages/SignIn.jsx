import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { auth, csrf, post } from '../api';
import Header from '../parts/Header';
import Problem from '../parts/Problem';
import { useAction } from '../parts/useAction';
import { safeNext, useSession, zoneHere } from '../session';

const NAMES = { google: 'Google', apple: 'Apple' };
const waitingFor = (body, id) => body?.data?.flows?.some((flow) => flow.id === id && flow.is_pending);

export default function SignIn() {
  const { me, providers, email_works, signup_open, provider_signup_open, demo, reload } = useSession();
  const open = signup_open !== false; // a copy saved before this was sent doesn't say
  // Google or Apple can be the only way to make an account: the site checks no addresses of its own.
  const withProvider = provider_signup_open === true && providers.length > 0;
  const names = providers.map((p) => NAMES[p]).join(' or ');
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [step, setStep] = useState('sign-in'); // sign-in, sign-up, verify, forgot, reset
  const [email, setEmail] = useState('');
  const { busy, error, run, setError } = useAction();
  const [team, setTeam] = useState(null); // the sample team, once the demo has made it

  useEffect(() => {
    // Back from Google or Apple without an account: say why. Or a code is still waiting to be typed in.
    auth('GET', 'session').catch((e) => {
      if (waitingFor(e.body, 'verify_email')) setStep('verify');
      else if (waitingFor(e.body, 'provider_signup'))
        setError('That email address already has an account here. Please sign in with your password.');
      else if (params.get('problem')) setError('That sign-in didn’t work. Please try again.');
    });
  }, [params, setError]);

  if (me) return <Navigate to={team ? `/team/${team}` : next} replace />;

  const go = (to) => {
    setError('');
    setStep(to);
  };

  // allauth answers 401 when there is one more step, such as typing the code from an email.
  const send = (path, data, onMore) =>
    run(async () => {
      try {
        await auth('POST', path, data);
        await reload();
      } catch (e) {
        if (e.status !== 401 || !onMore) throw e;
        await onMore(e.body);
      }
    });

  // One tap: the server makes a throwaway account with its own sample team and signs it in.
  const tryDemo = () =>
    run(async () => {
      const made = await post('/api/demo/', { time_zone: zoneHere() }).catch((e) => {
        throw e.status === 429 ? new Error('Too many tries from here. Try again in an hour.') : e;
      });
      setTeam(made.team);
      await reload();
    });

  const submit = (event) => {
    event.preventDefault();
    const { password, code } = Object.fromEntries(new FormData(event.target));
    const verify = (body) => {
      if (!waitingFor(body, 'verify_email')) throw new Error('That didn’t work. Please try again.');
      go('verify');
    };
    if (step === 'sign-in') send('login', { email, password }, verify);
    if (step === 'sign-up') send('signup', { email, password }, verify);
    if (step === 'verify') send('email/verify', { key: code.trim() });
    if (step === 'forgot') send('password/request', { email }, () => go('reset'));
    if (step === 'reset')
      send('password/reset', { key: code.trim(), password }, () => send('login', { email, password }, verify));
  };

  const title = {
    'sign-in': 'Sign in',
    'sign-up': 'Make an account',
    verify: 'Check your email',
    forgot: 'Forgot your password?',
    reset: 'Check your email',
  }[step];
  const button = {
    'sign-in': 'Sign in',
    'sign-up': 'Make account',
    verify: 'Continue',
    forgot: 'Email me a code',
    reset: 'Save new password',
  }[step];
  const first = step === 'sign-in' || step === 'sign-up';
  const hasCode = step === 'verify' || step === 'reset';

  return (
    <>
      <Header title="Team App">
        <p>Games, playing time, snacks and practice plans for your team, in one place.</p>
      </Header>
      <main className="in narrow">
        {first && demo && (
          <section className="card try">
            <h2>Just looking?</h2>
            <p>Open a made-up team, the Sea Turtles, as its coach. No account needed, and it’s deleted after a day.</p>
            <button className="btn wide" disabled={busy} onClick={tryDemo}>
              Try the demo
            </button>
          </section>
        )}
        <h2>{title}</h2>
        {next.startsWith('/join/') && first && (
          <p>You’re one step from your team. {open || withProvider ? 'Sign in or make an account to join.' : 'Sign in to join.'}</p>
        )}
        {first &&
          providers.map((provider) => (
            <form key={provider} method="post" action="/_allauth/browser/v1/auth/provider/redirect">
              <input type="hidden" name="csrfmiddlewaretoken" value={csrf()} />
              <input type="hidden" name="provider" value={provider} />
              <input type="hidden" name="process" value="login" />
              <input type="hidden" name="callback_url" value={`/sign-in?next=${encodeURIComponent(next)}`} />
              <button className="btn outline wide">Continue with {NAMES[provider]}</button>
            </form>
          ))}
        {first && providers.length > 0 && <p className="or">or use your email</p>}
        <form className="form" onSubmit={submit} key={step}>
          {!hasCode && (
            <label>
              Email
              <input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
          )}
          {hasCode && (
            <>
              <p>We sent a code{email && ` to ${email}`}. If you don’t see it, look in your spam folder.</p>
              <label>
                Code from the email
                <input name="code" autoComplete="one-time-code" autoCapitalize="characters" required autoFocus />
              </label>
            </>
          )}
          {step !== 'verify' && step !== 'forgot' && (
            <label>
              {step === 'reset' ? 'New password' : 'Password'}
              <input
                type="password"
                name="password"
                required
                minLength={step === 'sign-in' ? undefined : 8}
                autoComplete={step === 'sign-in' ? 'current-password' : 'new-password'}
              />
              {step !== 'sign-in' && <small>At least 8 characters.</small>}
            </label>
          )}
          <Problem>{error}</Problem>
          <button className="btn" disabled={busy}>
            {button}
          </button>
        </form>
        <p className="links">
          {step !== 'sign-in' && <button onClick={() => go('sign-in')}>Sign in</button>}
          {step === 'sign-in' && open && <button onClick={() => go('sign-up')}>Make an account</button>}
          {step === 'sign-in' && email_works && <button onClick={() => go('forgot')}>Forgot password</button>}
          {step === 'verify' && (
            <button onClick={() => run(() => auth('POST', 'email/verify/resend'))}>Send another code</button>
          )}
        </p>
        {!open && withProvider && step === 'sign-in' && <p>New here? Use Continue with {names} to make an account.</p>}
        {!open && !withProvider && step === 'sign-in' && (
          <p>New accounts are closed on this site. {demo ? 'You can still try the demo, or sign in if you already have an account.' : 'If you already have one, sign in.'}</p>
        )}
        <p className="dim">
          <Link to="/library">See the drills and skills</Link>. No account needed.
        </p>
        <p className="dim">
          <Link to="/privacy">What this app stores, and who sees it</Link>
        </p>
      </main>
    </>
  );
}
