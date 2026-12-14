import { HashRouter, Route, Routes } from 'react-router';
import Layout from './components/Layout';
import Home from './routes/Home';
import NotFound from './routes/NotFound';

/**
 * HashRouter keeps every route after the "#", so GitHub Pages only ever has to
 * serve index.html from /<repo-name>/ and deep links never 404.
 */
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
