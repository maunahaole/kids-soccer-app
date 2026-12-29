import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { auth, csrf } from '../api';
import Header from '../parts/Header';
import Problem from '../parts/Problem';
import { useAction } from '../parts/useAction';
import { useSession } from '../session';

const NAMES = { google: 'Google', apple: 'Apple' };
// Where to go after signing in. Only a page of this app, never another site.
const safe = (next) => (/^\/(?![/\\])/.test(next ?? '') ? next : '/');
const waitingFor = (body, id) => body?.data?.flows?.some((flow) => flow.id === id && flow.is_pending);

export default function SignIn() {
  const { me, providers, email_works, reload } = useSession();
  const [params] = useSearchParams();
  const next = safe(params.get('next'));
  const [step, setStep] = useState('sign-in'); // sign-in, sign-up, verify, forgot, reset
  const [email, setEmail] = useState('');
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    // Back from Google or Apple without an account: say why. Or a code is still waiting to be typed in.
    auth('GET', 'session').catch((e) => {
      if (waitingFor(e.body, 'verify_email')) setStep('verify');
      else if (waitingFor(e.body, 'provider_signup'))
        setError('That email address already has an account here. Please sign in with your password.');
      else if (params.get('problem')) setError('That sign-in didn’t work. Please try again.');
    });
  }, [params, setError]);

  if (me) return <Navigate to={next} replace />;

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
        <h2>{title}</h2>
        {next.startsWith('/join/') && first && <p>You’re one step from your team. Sign in or make an account to join.</p>}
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
          {step === 'sign-in' && <button onClick={() => go('sign-up')}>Make an account</button>}
          {step === 'sign-in' && email_works && <button onClick={() => go('forgot')}>Forgot password</button>}
          {step === 'verify' && (
            <button onClick={() => run(() => auth('POST', 'email/verify/resend'))}>Send another code</button>
          )}
        </p>
        <p className="dim">
          Just looking? <Link to="/library">See the drills and skills</Link>. No account needed.
        </p>
      </main>
    </>
  );
}
