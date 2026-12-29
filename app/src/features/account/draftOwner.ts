import { useMutation } from "@tanstack/react-query";
import { accountRevision } from "../../lib/accountSession";
import { accountApi } from "../../lib/accountApi";

// A failed session check must never grant access to guest drafts.
export async function resolveDraftOwner() {
  const { user } = await accountApi.session();
  return user?.id ?? null;
}

// Per-call mutation callbacks are dropped if the picker unmounts during the check.
export function useDraftAction(setError: (message: string) => void) {
  const check = useMutation({ mutationFn: resolveDraftOwner, networkMode: "always" });
  function run(action: (owner: string | null) => void) {
    const revision = accountRevision();
    check.mutate(undefined, {
      onSuccess(owner) {
        if (revision !== accountRevision()) return;
        action(owner);
      },
      onError() { setError("Could not check your account. Try again."); },
    });
  }
  return { run, pending: check.isPending };
}
