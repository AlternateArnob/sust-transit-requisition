import type { Router } from "express";

/** A route the application registers, as `METHOD /path/{param}` (OpenAPI notation). */
export interface RegisteredRoute {
  method: string;
  path: string;
}

interface Layer {
  rawPath?: string | RegExp | Array<string | RegExp>;
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: Layer[] };
}

const toOpenApiPath = (path: string): string => path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");

/** Walks an Express 5 router tree and lists every method + path it can answer. */
export function listRoutes(router: Router, prefix = ""): RegisteredRoute[] {
  const routes: RegisteredRoute[] = [];
  for (const layer of (router as unknown as { stack: Layer[] }).stack) {
    if (layer.route) {
      const path = layer.route.path === "/" ? "" : layer.route.path;
      for (const method of Object.keys(layer.route.methods)) {
        routes.push({ method: method.toUpperCase(), path: toOpenApiPath(prefix + path) || "/" });
      }
    } else if (layer.handle?.stack) {
      const mount = typeof layer.rawPath === "string" && layer.rawPath !== "/" ? layer.rawPath : "";
      routes.push(...listRoutes(layer.handle as unknown as Router, prefix + mount));
    }
  }
  return routes;
}
