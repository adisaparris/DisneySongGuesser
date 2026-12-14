import './App.css';
import { APP_NAME, FOOTER_DISCLAIMER } from './config';

export default function App() {
  return (
    <>
      <header className="app-header">
        <h1 className="app-title">{APP_NAME}</h1>
      </header>
      <main className="app-main">
        <p>Name the song from the tiniest slice. Coming soon.</p>
      </main>
      <footer className="app-footer">
        <p>{FOOTER_DISCLAIMER}</p>
      </footer>
    </>
  );
}
