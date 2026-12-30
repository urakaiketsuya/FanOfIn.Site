import { useMemo, useState } from 'react';
import type { Card } from '@gatcg/shared';
import CardResult from '../../components/CardResult';
import Button from '../../components/ui/Button';
import { TextInput } from '../../components/ui/FormControl';
import { referenceSwap } from '../card-discovery/referenceSwap';
import type { DeckWorkspace } from '../deckbuilder/persistence/deckWorkspace';
import type { ReportSwap } from './reportModel';

export default function ManualSwap({ deck, cards, onPreview }: {
  deck: DeckWorkspace; cards: Map<string, Card>; onPreview: (swap: ReportSwap) => void;
}) {
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState('');
  const [query, setQuery] = useState('');
  const options = [...new Set(deck.main.filter(l => l.quantity > 0 && !deck.printings?.main?.[l.name]?.length).map(l => l.name))].sort();
  const matches = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!cut || !text) return [];
    const results: string[] = [];
    const names = [...cards.keys()].filter(n => n.toLowerCase().includes(text));
    names.sort((a,b) => Number(b.toLowerCase() === text) - Number(a.toLowerCase() === text) || a.localeCompare(b));
    for (const name of names) {
      if (referenceSwap(deck, cut, name, cards)) results.push(name);
      if (results.length === 6) break;
    }
    return results;
  }, [cards, cut, deck, query]);
  return <div className="mt-3">
    <Button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close swap picker' : 'Test a swap'}</Button>
    {open && <div className="mt-3 space-y-3">
      {!options.length ? <p role="status">No editable Main cards.</p> : <label className="block text-sm">Remove one copy
        <select className="mt-1 block min-h-control w-full min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base p-2"
          value={cut} onChange={e => { setCut(e.target.value); setQuery(''); }}>
          <option value="">Choose a Main card</option>{options.map(n => <option key={n}>{n}</option>)}
        </select>
      </label>}
      {cut && <label className="block text-sm">Add one copy
        <TextInput className="mt-1 w-full" type="search" value={query} placeholder="Search replacements by name" onChange={e => setQuery(e.target.value)} />
      </label>}
      {query.trim() && !matches.length && <p role="status">No eligible replacements found.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{matches.map(add =>
        <CardResult key={add} name={add} card={cards.get(add)} newTab>
          <Button className="mt-2 w-full" onClick={() => onPreview({ cut, add, referenceId: '', reason: '', gain: 0 })}>Compare</Button>
        </CardResult>)}</div>
    </div>}
  </div>;
}
