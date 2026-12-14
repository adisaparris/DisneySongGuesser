import { Link } from 'react-router';

export default function Home() {
  return (
    <>
      <p>Name the song from the tiniest slice. Coming soon.</p>
      <p>
        <Link to="/spike">Developer: audio spike</Link>
      </p>
    </>
  );
}
