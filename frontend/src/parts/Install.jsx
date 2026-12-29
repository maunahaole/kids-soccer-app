import { useEffect, useState } from 'react';

const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));

/** How to put the app on the home screen. Android can ask. On an iPhone people do it from the Share menu. */
export default function Install() {
  const [ask, setAsk] = useState(null);
  const [hidden, setHidden] = useState(() => standalone() || localStorage.getItem('install') === 'no');

  useEffect(() => {
    const ready = (event) => {
      event.preventDefault();
      setAsk(event);
    };
    const done = () => setHidden(true);
    addEventListener('beforeinstallprompt', ready);
    addEventListener('appinstalled', done);
    return () => {
      removeEventListener('beforeinstallprompt', ready);
      removeEventListener('appinstalled', done);
    };
  }, []);

  if (hidden || (!ask && !isApple)) return null;
  return (
    <aside className="install">
      <p>
        <b>Keep this on your home screen.</b>{' '}
        {ask ? 'It opens like any other app.' : 'In Safari, tap Share, then “Add to Home Screen”.'}
      </p>
      <div>
        {ask && (
          <button className="btn" onClick={() => ask.prompt()}>
            Add it
          </button>
        )}
        <button
          className="plain"
          onClick={() => {
            localStorage.setItem('install', 'no');
            setHidden(true);
          }}
        >
          Not now
        </button>
      </div>
    </aside>
  );
}
