import { Suspense, lazy } from "react";
import { Link, Outlet, createHashHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { SearchApp } from "@/SearchApp";

const SearchPlayground = lazy(() =>
  import("@/SearchPlayground").then((module) => ({ default: module.SearchPlayground })),
);

function PlaygroundRoute() {
  return (
    <Suspense fallback={<div className="pm-search-shell" style={{ padding: "1.5rem" }}>Loading playground…</div>}>
      <SearchPlayground />
    </Suspense>
  );
}

function RouterNotFound() {
  return (
    <main className="pm-search-app xblox-app xblox-app--standalone">
      <div className="pm-search-shell" style={{ padding: "1.5rem" }}>
        <h1 className="mt-0 text-lg font-semibold">404</h1>
        <p>No route matched this URL.</p>
        <p className="mt-4">
          <Link to="/">Search</Link>
          {" · "}
          <Link to="/playground">Playground</Link>
        </p>
      </div>
    </main>
  );
}

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: SearchApp,
});

const playgroundRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/playground",
  component: PlaygroundRoute,
});

const routeTree = rootRoute.addChildren([indexRoute, playgroundRoute]);

export const router = createRouter({
  routeTree,
  history: createHashHistory(),
  defaultNotFoundComponent: RouterNotFound,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
