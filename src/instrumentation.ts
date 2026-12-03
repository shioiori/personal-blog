import type { Instrumentation } from "next";
import { logError } from "./lib/logger";

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  logError(`${context.routeType} ${request.method} ${context.routePath}`, error, { path: request.path });
};
