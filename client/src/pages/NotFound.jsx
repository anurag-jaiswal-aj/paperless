import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center">
      <h1 className="text-4xl font-bold mb-3">404 — Page Not Found</h1>
      <p className="text-base opacity-75 max-w-md mb-6">
        The page you requested does not exist or may have been moved.
      </p>
      <div className="flex gap-3">
        <Link to="/dashboard" className="btn btn-primary">
          Go to Dashboard
        </Link>
        <Link to="/" className="btn btn-secondary">
          Home
        </Link>
      </div>
    </div>
  );
}
