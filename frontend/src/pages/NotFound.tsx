import { Link } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { Empty } from "../components/States";

export function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <div className="panel">
        <Empty>There is nothing at this address.</Empty>
        <div className="text-center">
          <Link className="btn ghost" to="/">
            Go to the dashboard
          </Link>
        </div>
      </div>
    </>
  );
}
