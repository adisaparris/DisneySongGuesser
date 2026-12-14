import { Link } from 'react-router';

export default function NotFound() {
  return (
    <>
      <h2>This page is missing from the book</h2>
      <p>
        <Link to="/">Back to the first page</Link>
      </p>
    </>
  );
}
