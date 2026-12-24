import type { Card } from './api-types.js';
import type { CounterProfile } from './counterProfiles.js';
import { range, toggle } from './championResourceProfiles.js';

type Has = (name: string) => boolean;
const oneEnlighten = new Set(['Channel the Wind', 'Empowering Enlightenment', 'Lu Xun, Pyre Strategist',
  'Displace', 'Glacial Guidance', 'Sage Protection', 'Scattering Gusts', 'Zephyr Assistant']);
const action = 1, spell = 2, arcane = 4, peer = 8, gainUnit = 16;

export function raiProfile(has: Has): CounterProfile {
  const archmage = has('Rai, Archmage'), weaver = has('Rai, Mana Weaver'), storm = has('Rai, Storm Seer');
  const level = storm || weaver ? 3 : archmage ? 2 : 1;
  return {
    champion: 'Rai, Spellcrafter', materialSupport: c => ['Jewel of Enlightenment', 'Crystal of Argus', 'Endura, Reimagined', 'Endura, Scepter of Ignition'].includes(c.name),
    id: 'rai-enlighten', title: 'Enlighten', unit: 'enlighten', thresholds: [3, 4, 6],
    controls: [range('plays', 'Source cards activated', 3),
      ...(archmage ? [range('turns', 'Distinct Archmage turns')] : []),
      ...(storm ? [range('banish', 'Arcane Mage Spells banished before play', 0)] : []),
      ...(has('Jewel of Enlightenment') ? [toggle('jewel', 'Banish Jewel before play')] : []),
      ...(has('Endura, Reimagined') && has('Endura, Scepter of Ignition') ? [toggle('endura', 'Banish Scepter for Endura on entry')] : []),
      ...(weaver ? [toggle('copy', 'Spend four on an available spell copy'),
        toggle('early', 'Draw at first opportunity before copying')] : []),
      toggle('draw', 'Spend three for a draw after play')],
    pools: [{ label: 'Mage actions', matches: n => !!(n & action) },
      { label: 'Mage Spells', matches: n => !!(n & spell) },
      { label: 'Enlighten sources', matches: n => n >= peer },
      ...(storm ? [{ label: 'Arcane Mage Spells', matches: (n: number) => !!(n & arcane) }] : [])],
    source(c) {
      const mage = c.classes.includes('MAGE');
      const isSpell = mage && c.subtypes.includes('SPELL');
      const gain = c.name === 'Careful Study' ? 5 : Number(oneEnlighten.has(c.name));
      return (mage && c.types.includes('ACTION') ? action : 0) | (isSpell ? spell : 0)
        | (isSpell && c.element === 'ARCANE' ? arcane : 0) | (c.name === 'Peer into Mana' ? peer : 0) | gain * gainUnit;
    },
    resolve(hits, b, v) {
      b.gain(2 + (v.jewel ?? 0) + 2 * (v.endura ?? 0));
      const banished = Math.min(v.banish ?? 0, hits.filter(n => n & arcane).length);
      let reserved = banished, triggers = 0, copied = 0, ready = 0, played = 0, draws = 0;
      for (const flags of hits) {
        if (played >= v.plays) break;
        if ((flags & arcane) && reserved) { reserved--; continue; }
        played++;
        if ((flags & action) && triggers < (v.turns ?? 0)) { b.gain(1); triggers++; }
        if (v.early && !draws && !copied && b.pay(3)) draws++;
        // The activation must still be on the stack. Its resolution cannot fund its own copy.
        const canCopy = weaver && !copied && (flags & spell) && b.available >= 4;
        if (canCopy) ready = 1;
        const copy = canCopy && v.copy && b.pay(4);
        if (copy) copied++;
        const gain = flags & peer ? 2 + level + banished : Math.floor(flags / gainUnit);
        b.gain(gain * (copy ? 2 : 1));
      }
      const affordable = Math.floor(b.available / 3);
      if (v.draw && b.pay(3)) draws++;
      const metrics: Record<string, number> = { 'Archmage triggers': triggers,
        'Draws affordable before drawing': affordable, 'Cards drawn': draws };
      if (weaver) {
        metrics['Mana Weaver copy chance'] = ready;
        metrics['Spells copied'] = copied;
      }
      if (storm) metrics['Storm Seer level'] = level + banished;
      if (has('Crystal of Argus')) metrics['Argus level bonus after spending'] = Math.floor(b.available / 3);
      return metrics;
    },
  };
}

const sing = 16;
type Song = { name: string; cost: number };
export function casellaProfile(has: Has, songs: Song[]): CounterProfile {
  const wistful = has('Casella, Wistful Refrain');
  const ordered = songs.slice().sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  return {
    usesSongs: true, champion: 'Casella, Volant Songstress', id: 'casella-aria', title: 'Aria', unit: 'aria', thresholds: [1, 2, 3, 5],
    controls: [range('plays', 'Empower cards converted before leveling'), toggle('entry', 'Convert entry Empower', true),
      ...(ordered.length ? [toggle('song', 'Use one additional Sing opportunity'),
        range('sings', 'Main Sing effects resolved', 0, 4),
        ...(has("Casella, Sky's Cantatrice") ? [range('lineage', 'Paid inner champion banishes', 0, 1 + Number(wistful))] : []),
        toggle('repeat', 'Repeat the cheapest Song instead of new Premieres')] : [])],
    pools: [{ label: 'Fixed Empower', matches: n => !!(n % sing) }, { label: 'Direct Sing', matches: n => n >= sing }],
    source(c: Card) {
      const text = (c.effect ?? '').replaceAll('*', '');
      const amount = Number(/^Empower (\d+)\./i.exec(text)?.[1] ?? 0);
      return amount + (/Casella sings\./i.test(text) && c.name !== "Forese's Confession" ? sing : 0);
    },
    resolve(hits, b, v) {
      b.gain(2 * v.entry);
      for (const n of hits.filter(n => n % sing).slice(0, v.plays)) b.gain(n % sing);
      if (wistful) b.gain(2 * v.entry);
      const metrics: Record<string, number> = {};
      if (wistful) metrics['Wistful Refrain draw chance'] = Number(b.available >= 5);
      if (!ordered.length) return metrics;
      metrics['Affordable Songs'] = ordered.filter(s => s.cost <= b.available).length;
      for (const s of ordered) metrics[s.name + ' payment chance'] = Number(b.available >= s.cost);
      const direct = hits.filter(n => n >= sing).length;
      metrics['Sing with affordable Song chance'] = Number(direct > 0 && b.available >= ordered[0].cost);
      const ordinary = v.song + Math.min(direct, v.sings);
      let paid = 0, faceUp = 0;
      for (let i = 0; i < ordinary + (v.lineage ?? 0); i++) {
        const song = ordered[v.repeat ? 0 : i] ?? ordered[0];
        if (!b.pay(song.cost)) break;
        paid++;
        const premiere = i === 0 || (!v.repeat && i < ordered.length);
        if (premiere) faceUp++;
        // Wistful leaves first. Banishing Volant removes aria conversion.
        if (premiere && song.name === 'Skyward Requiem' && i < ordinary + Number(wistful)) b.gain(2);
      }
      metrics['Songs paid'] = paid;
      metrics['Distinct Premieres'] = faceUp;
      metrics['Four face-up Songs chance'] = Number(faceUp >= 4);
      return metrics;
    },
  };
}
