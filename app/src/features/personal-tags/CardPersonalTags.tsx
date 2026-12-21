import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { Card } from "@gatcg/shared";
import { PersonalContext, usePersonalTags } from "./usePersonalTags";
import { TagAction } from "./TagControls";
import TagEditor from "./TagEditor";

export default function CardPersonalTags({card}: {card: Card}) {
  const navigate = useNavigate();
  const store = usePersonalTags();
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("editTags") !== "1") return;
    store.show({card});
    setParams(prev => { prev.delete("editTags"); return prev; }, {replace:true});
  }, [params, card, store, setParams]);
  return <PersonalContext.Provider value={{store, filter: tag => navigate("/cards", {state:{personalTagId:tag.id}})}}>
    <TagAction card={card} detail/>
    <TagEditor store={store}/>
  </PersonalContext.Provider>;
}
