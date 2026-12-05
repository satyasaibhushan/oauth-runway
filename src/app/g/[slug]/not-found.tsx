import Link from "next/link";

export default function GuideNotFound() {
  return (
    <div className="wrap py-20">
      <h1 className="h-page m-0">No guide at this address</h1>
      <p className="lead muted mt-4">The app may not be in the library yet. Search the library, or have the agent research it and write one.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link className="btn" href="/">
          Search the library
        </Link>
        <Link className="btn btn-ghost" href="/generate">
          Generate a guide
        </Link>
      </div>
    </div>
  );
}
