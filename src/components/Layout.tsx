import { Link, NavLink, Outlet } from 'react-router';
import { APP_NAME, FOOTER_DISCLAIMER } from '../config';
import { Flourish, Sparkle } from '../theme/ornaments';
import './Layout.css';

/**
 * Page chrome shared by every route: the book's page with its title and the
 * modes, the content, and the required disclaimer on the desk below.
 */
export default function Layout() {
  return (
    <>
      <div className="book-page">
        <header className="app-header">
          <h1 className="app-title">
            <Link to="/" className="gilt">
              {APP_NAME}
            </Link>
          </h1>
          <Flourish className="app-header__flourish" />
          <nav className="app-nav" aria-label="Modes">
            <NavLink to="/" end>
              Unlimited
            </NavLink>
            <NavLink to="/daily">Daily Song</NavLink>
            <NavLink to="/movie">Guess the Movie</NavLink>
          </nav>
        </header>
        <main className="app-main">
          <Outlet />
        </main>
      </div>
      <footer className="app-footer">
        <Sparkle className="app-footer__star" />
        <p>{FOOTER_DISCLAIMER}</p>
      </footer>
    </>
  );
}
