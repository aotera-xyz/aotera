import Link from "next/link";

export default function NotFound() {
  return (
    <section className="page-top pb-28">
      <div className="wrap text-center">
        <p className="label m-0">404 · not on this path</p>
        <h1 className="t-h2 mt-6">This page is not in the set.</h1>
        <Link href="/" className="btn btn-orange mt-10">
          Back home
        </Link>
      </div>
    </section>
  );
}
