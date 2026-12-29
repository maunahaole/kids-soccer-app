import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { saved } from './api';
import App from './App';
import './app.css';

/** Something broke while drawing a screen. Without this the whole page would go blank. */
class Mishap extends Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="wait">
        <img src="/icons/icon.svg" alt="" width="96" height="96" />
        <p role="alert">Something went wrong. Please reload the app.</p>
        <button
          className="btn"
          onClick={() => {
            // A saved copy in an old shape could be what broke the screen, so start again without them.
            saved.clear();
            location.reload();
          }}
        >
          Reload
        </button>
      </main>
    );
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Mishap>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Mishap>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
