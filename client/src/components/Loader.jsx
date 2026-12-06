const Loader = ({ size = 'md' }) => {
  const sizes = {
    sm: 'h-4 w-4',
    md: 'h-8 w-8',
    lg: 'h-12 w-12'
  };

  return (
    <div role="status" aria-live="polite" className="flex justify-center items-center p-4">
      <div
        className={`${sizes[size]} border-4 border-current border-t-transparent rounded-full animate-spin`}
        aria-hidden="true"
      ></div>
      <span className="sr-only">Loading...</span>
    </div>
  );
};

export default Loader;
