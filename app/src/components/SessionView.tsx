import { useEffect, useState, useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ToastProvider from "./ui/toast/ToastProvider";
import App from "../App";
import { accountApi } from "../lib/accountApi";
import { accountView, subscribeAccount, watchAccount } from "../lib/accountSession";

// Replace account-dependent React state and query results without reloading
// the document, replacing the public catalog or deleting per-owner drafts.
function AccountView() {
  const [client] = useState(() => new QueryClient());
  useEffect(() => () => client.clear(), [client]);
  return <QueryClientProvider client={client}><ToastProvider><App /></ToastProvider></QueryClientProvider>;
}

export default function SessionView() {
  const revision = useSyncExternalStore(subscribeAccount, accountView);
  useEffect(() => watchAccount(accountApi.session), []);
  return <AccountView key={revision} />;
}
