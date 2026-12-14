import { Link, Outlet } from 'react-router';
import { APP_NAME, FOOTER_DISCLAIMER } from '../config';
import './Layout.css';

/** Page chrome shared by every route: title, content, and the required disclaimer. */
export default function Layout() {
  return (
    <>
      <header className="app-header">
        <h1 className="app-title">
          <Link to="/">{APP_NAME}</Link>
        </h1>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
      <footer className="app-footer">
        <p>{FOOTER_DISCLAIMER}</p>
      </footer>
    </>
  );
}
