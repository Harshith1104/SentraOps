import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";
import { useDispatch, useSelector } from "react-redux";
import type { AuthPayload, UserProfile } from "../../../packages/shared/contracts.js";

const slice = createSlice({
  name: "session",
  initialState: { user: null as UserProfile | null, accessToken: "" },
  reducers: {
    session: (_state, action: PayloadAction<AuthPayload>) => action.payload,
    profile: (state, action: PayloadAction<UserProfile>) => {
      state.user = action.payload;
    },
    logout: () => ({ user: null, accessToken: "" }),
  },
});
export const sessionActions = slice.actions;
const transport = fetchBaseQuery({
  baseUrl: "/api/v1",
  credentials: "same-origin",
  timeout: 15000,
  prepareHeaders: (headers, { getState }) => {
    const { accessToken } = (getState() as { session: { accessToken: string } }).session;
    if (accessToken) headers.set("authorization", "Bearer " + accessToken);
    return headers;
  },
});
let refreshing: Promise<boolean> | null = null;
export async function withRefreshLock<T>(request: () => Promise<T>): Promise<T> {
  if (navigator.locks) return await navigator.locks.request("sentraops-session-refresh", request);
  return request();
}
const authorized: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extra,
) => {
  const url = typeof args === "string" ? args : args.url;
  const initial = await transport(args, api, extra);
  if (initial.error?.status !== 401 || url.startsWith("/auth/") || url.startsWith("/demo/"))
    return initial;
  if (!refreshing)
    refreshing = withRefreshLock(() =>
      Promise.resolve(transport({ url: "/auth/refresh", method: "POST" }, api, extra)),
    )
      .then((result) => {
        if (result.data) {
          api.dispatch(sessionActions.session(result.data as AuthPayload));
          return true;
        }
        if (result.error?.status === 401) api.dispatch(sessionActions.logout());
        return false;
      })
      .finally(() => {
        refreshing = null;
      });
  return (await refreshing) ? transport(args, api, extra) : initial;
};
const workspaceId = (url: string) => /^\/orgs\/([^/?]+)/.exec(url)?.[1];

export const api = createApi({
  baseQuery: authorized,
  tagTypes: ["Workspace", "Organizations"],
  endpoints: (build) => ({
    read: build.query<unknown, string>({
      query: (url) => url,
      providesTags: (_, __, arg) => {
        const id = workspaceId(arg);
        return arg === "/orgs" ? ["Organizations"] : id ? [{ type: "Workspace", id }] : [];
      },
    }),
    write: build.mutation<unknown, FetchArgs>({
      query: (payload) => payload,
      invalidatesTags: (_, error, { url }) => {
        if (error) return [];
        if (url === "/orgs" || url === "/orgs/invitations/accept") return ["Organizations"];
        const id = workspaceId(url);
        return id
          ? [
              { type: "Workspace", id },
              ...(url === "/orgs/" + id + "/settings" ? ["Organizations" as const] : []),
            ]
          : [];
      },
    }),
  }),
});
export const store = configureStore({
  reducer: { session: slice.reducer, [api.reducerPath]: api.reducer },
  middleware: (getDefault) => getDefault().concat(api.middleware),
});
export type RootState = ReturnType<typeof store.getState>;
export const useAppDispatch = useDispatch.withTypes<typeof store.dispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
export function useRead<T>(
  path: string,
  options: { skip?: boolean; pollingInterval?: number } = {},
) {
  const query = api.useReadQuery(path, options);
  return { ...query, data: query.currentData as T | undefined };
}
export const useWrite = api.useWriteMutation;
export function apiError(error: unknown) {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error &&
    "data" in error &&
    typeof error.data === "object" &&
    error.data &&
    "error" in error.data
  )
    return String(error.data.error);
  return "The request could not be completed. Try again.";
}
export function queryString(input: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(input))
    if (value !== undefined && value !== "") query.set(key, String(value));
  const suffix = query.toString();
  return suffix ? "?" + suffix : "";
}
export async function download(path: string, filename: string) {
  const token = store.getState().session.accessToken;
  const response = await fetch("/api/v1" + path, { headers: { authorization: "Bearer " + token } });
  if (!response.ok) throw new Error("Export is unavailable.");
  save(await response.blob(), filename);
}
export function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function assistantStream(
  path: string,
  body: { threadId: string; question: string; incidentId?: string },
  options: {
    signal: AbortSignal;
    onProgress: (message: string) => void;
    onText: (text: string) => void;
  },
) {
  const response = await fetch("/api/v1" + path, {
    method: "POST",
    signal: options.signal,
    headers: {
      accept: "text/event-stream",
      "content-type": "application/json",
      authorization: "Bearer " + store.getState().session.accessToken,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(detail.error ?? "The assistant could not be reached.");
  }
  if (!response.body) throw new Error("This browser could not read the assistant response.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let complete = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += value;
      let boundary = pending.indexOf("\n\n");
      while (boundary >= 0) {
        const [header, body] = pending.slice(0, boundary).split("\n");
        pending = pending.slice(boundary + 2);
        const data = JSON.parse(body.slice(6)) as { text?: string; message?: string };
        if (header === "event: progress" && data.message) options.onProgress(data.message);
        if (header === "event: text" && data.text) options.onText(data.text);
        if (header === "event: complete") complete = true;
        if (header === "event: error")
          throw new Error(data.message ?? "Assistant response failed.");
        boundary = pending.indexOf("\n\n");
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (!complete) throw new Error("The assistant response ended early. Try again.");
}
