import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap py-20">
      <h1 className="h-page m-0">Nothing at this address</h1>
      <p className="lead muted mt-4">The page may have moved. The library lists every guide, and the agent can write one for an app that is missing.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link className="btn" href="/">
          Open the library
        </Link>
        <Link className="btn btn-ghost" href="/generate">
          Generate a guide
        </Link>
      </div>
    </div>
  );
}
