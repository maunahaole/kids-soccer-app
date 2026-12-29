import { MODEL } from '../import/ollama';

/** Which model to use, and what's left to set up. `button` is the one to press again afterwards. */
export default function OllamaHelp({ ollama, button }) {
  const { found, model, setModel, busy, get } = ollama;
  if (!found) return null;
  return (
    <>
      {found.models.length > 1 && (
        <label>
          Model
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {found.models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      )}
      {!busy && found.state !== 'ready' && <SetUp state={found.state} button={button} />}
      {!busy && found.state === 'ready' && !found.models.length && (
        <div className="card">
          <h3>One download to go</h3>
          <p>Ollama is ready, but it needs a model. {MODEL} is free and about 5 GB, so use Wi-Fi.</p>
          <button type="button" className="btn" onClick={get}>
            Download {MODEL}
          </button>
        </div>
      )}
    </>
  );
}

function SetUp({ state, button }) {
  const site = location.origin;
  const windows = /Win/.test(navigator.userAgent);
  const command = windows ? `setx OLLAMA_ORIGINS "${site}"` : `launchctl setenv OLLAMA_ORIGINS "${site}"`;
  return (
    <div className="card">
      <h3>{state === 'off' ? 'Set up Ollama' : 'Let this site use Ollama'}</h3>
      <ol>
        {state === 'off' && (
          <li>
            Install Ollama from <a href="https://ollama.com/download">ollama.com/download</a> and open it.
          </li>
        )}
        <li>
          Open {windows ? 'Command Prompt' : 'Terminal'}, paste this line and press Enter. It lets this site, and no other, use Ollama.
          <code>{command}</code>
        </li>
        <li>Quit Ollama from its icon {windows ? 'by the clock' : 'at the top of the screen'}, and open it again.</li>
        <li>
          Press <b>{button}</b> again. If your browser asks to reach apps or devices on this computer, allow it.
        </li>
      </ol>
      {!windows && <p className="dim">After your Mac restarts, you’ll need steps {state === 'off' ? '2 and 3' : '1 and 2'} again.</p>}
      {/Linux/.test(navigator.userAgent) && (
        <p>
          On Linux, set <code>OLLAMA_ORIGINS={site}</code> as <a href="https://docs.ollama.com/faq">Ollama’s guide</a> shows, instead of the line above.
        </p>
      )}
    </div>
  );
}
