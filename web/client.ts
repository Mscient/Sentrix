import axios from "axios";
import { QueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { type State, type Action } from "../shared/domain";
export const api = axios.create({ baseURL: "/api", timeout: 32000 });
api.interceptors.request.use((cfg) => {
  const token = sessionStorage.getItem("sx");
  if (token) cfg.headers.Authorization = "Bearer " + token;
  return cfg;
});
export const message = (e: unknown): string =>
  axios.isAxiosError(e)
    ? e.response?.data?.error ||
      "Unable to reach Sentrix. Check the service and try again."
    : "Action failed.";
export const queries = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: true, retry: false, staleTime: 15000 },
  },
});
export const invalidate = () => queries.invalidateQueries();
export const get = <T>(url: string) => api.get<T>(url).then((r) => r.data);
export type Context = {
  s: State;
  act: (a: Action) => Promise<boolean>;
  busy: boolean;
};
export const Workspace = createContext<Context | null>(null);
export const useWorkspace = () => useContext(Workspace)!;
export const money = (n: number) => "₹" + n.toLocaleString("en-IN");
export const pct = (n: number) => (n * 100).toFixed(1) + "%";
export const stamp = (n: number) =>
  new Date(36000000 + n).toISOString().slice(11, 19);
