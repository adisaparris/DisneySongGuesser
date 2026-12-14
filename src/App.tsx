import { HashRouter, Route, Routes } from 'react-router';
import Layout from './components/Layout';
import ChallengePage from './routes/Challenge';
import Daily from './routes/Daily';
import GuessTheMovie from './routes/GuessTheMovie';
import NotFound from './routes/NotFound';
import Unlimited from './routes/Unlimited';
import SpikePage from './spike/SpikePage';

/**
 * HashRouter keeps every route after the "#", so GitHub Pages only ever has to
 * serve index.html from /<repo-name>/ and deep links never 404.
 */
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Unlimited />} />
          <Route path="daily" element={<Daily />} />
          <Route path="movie" element={<GuessTheMovie />} />
          <Route path="c/:code" element={<ChallengePage />} />
          <Route path="spike" element={<SpikePage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
