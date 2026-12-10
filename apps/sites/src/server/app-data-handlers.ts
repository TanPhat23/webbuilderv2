import { verifySameOriginRequest } from "@webbuilder/site-runtime/supabase-auth";
import { handleAppDataRequest, type AppDataRouteDeps, type AppDataTarget } from "./app-data-route";
import { forwardAppData, resolveVisitorHeadersForRequest } from "./go-api";

const deps: AppDataRouteDeps = {
  isSameOrigin: verifySameOriginRequest,
  resolveVisitor: async (projectId, request) => {
    const visitor = await resolveVisitorHeadersForRequest(projectId, request);
    return { headers: visitor.headers, setCookieHeader: visitor.setCookieHeader };
  },
  forward: forwardAppData,
};

export const serveAppData = (request: Request, target: AppDataTarget): Promise<Response> =>
  handleAppDataRequest(request, target, deps);
